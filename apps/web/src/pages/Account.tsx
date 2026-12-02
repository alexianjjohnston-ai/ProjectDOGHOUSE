import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMoney } from '@dh/shared';
import { get, post, put } from '../api';
import { useSession } from '../store';
import { gameLabel, useSlots } from '../components/Cards';

const toDollars = (v: string | null) => (v === null ? '' : (Number(v) / 100).toFixed(2));

export function Account() {
  const s = useSession();
  const [limits, setLimits] = useState<any>(null);
  const [excluded, setExcluded] = useState<string | null>(null);
  const [dep, setDep] = useState('');
  const [loss, setLoss] = useState('');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [days, setDays] = useState(7);

  const load = () =>
    get('/account/limits').then((r) => {
      setLimits(r.limits);
      setExcluded(r.selfExcludedUntil);
      setDep(toDollars(r.limits.daily_deposit));
      setLoss(toDollars(r.limits.daily_loss));
    });
  useEffect(() => {
    if (s.user) void load();
  }, [s.user]);

  if (!s.user) return <div className="page"><p>Please log in.</p></div>;

  const act = (fn: () => Promise<unknown>, ok: string) => async () => {
    try {
      await fn();
      s.toast(ok);
      await load();
    } catch (e) {
      s.toast((e as Error).message, 'err');
    }
  };

  return (
    <div className="page narrow">
      <h1>Account</h1>
      <div className="panel">
        <h2>Profile</h2>
        <dl className="kv">
          <dt>Username</dt><dd>{s.user.username}</dd>
          <dt>Identity verification</dt>
          <dd>
            <span className={`status ${s.user.kycStatus}`}>{s.user.kycStatus}</span>
            {(s.user.kycStatus === 'none' || s.user.kycStatus === 'rejected') && (
              <button className="link" onClick={act(() => post('/account/kyc'), 'Verification requested.')}> Start verification</button>
            )}
          </dd>
        </dl>
      </div>

      <div className="panel">
        <h2>Daily limits</h2>
        <p className="muted">Lower limits apply immediately. Raising or removing a limit takes effect after 24 hours.</p>
        <div className="form grid2">
          <label>Deposit limit per 24h ($)
            <input inputMode="decimal" placeholder="No limit" value={dep} onChange={(e) => setDep(e.target.value)} />
          </label>
          <label>Loss limit per 24h ($)
            <input inputMode="decimal" placeholder="No limit" value={loss} onChange={(e) => setLoss(e.target.value)} />
          </label>
        </div>
        {limits?.pending_effective_at && (
          <p className="notice">A change is scheduled for {new Date(limits.pending_effective_at).toLocaleString()}.</p>
        )}
        <button className="btn btn-blue" onClick={act(() => put('/account/limits', { dailyDeposit: dep || null, dailyLoss: loss || null }), 'Limits saved.')}>Save limits</button>
      </div>

      <div className="panel">
        <h2>Take a break</h2>
        {excluded && new Date(excluded) > new Date() ? (
          <p className="notice">You are self-excluded until {new Date(excluded).toLocaleString()}. You can still withdraw.</p>
        ) : (
          <>
            <p className="muted">Self-exclusion blocks betting and deposits for the chosen period. It cannot be undone early.</p>
            <div className="inline-form">
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[[1, '24 hours'], [7, '7 days'], [30, '30 days'], [180, '6 months'], [365, '1 year'], [3650, 'Permanently (10 years)']].map(([d, l]) => (
                  <option key={d} value={d}>{l}</option>
                ))}
              </select>
              <button className="btn btn-ghost danger" onClick={() => confirm('Self-exclude now? This cannot be reversed early.') && void act(() => post('/account/self-exclude', { days }), 'Self-exclusion active.')()}>
                Self-exclude
              </button>
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <h2>Password</h2>
        <div className="form grid2">
          <label>Current password<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label>New password (10+ characters)<input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        </div>
        <div className="inline-form">
          <button className="btn btn-blue" onClick={act(async () => { await post('/auth/password', pw); setPw({ current: '', next: '' }); }, 'Password changed. Other sessions were signed out.')}>Change password</button>
          <button className="btn btn-ghost" onClick={() => void post('/auth/logout-all').then(() => location.reload())}>Sign out everywhere</button>
        </div>
      </div>
    </div>
  );
}

export function MyBets() {
  const s = useSession();
  const slots = useSlots();
  const [bets, setBets] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  useEffect(() => {
    if (s.user) get('/bets/mine').then((r) => setBets(r.bets));
  }, [s.user]);
  if (!s.user) return <div className="page"><p>Please log in.</p></div>;

  async function open(id: string) {
    setDetail((await get(`/bets/${id}`)).bet);
  }
  const verifyLink = (b: any) => {
    const game = b.game.startsWith('slot:') ? 'slot' : b.game;
    const q = new URLSearchParams({ game, serverSeed: b.server_seed ?? '', clientSeed: b.client_seed, nonce: String(b.nonce), params: JSON.stringify(b.params ?? {}) });
    if (game === 'slot') q.set('slug', b.game.slice(5));
    return `/fairness?${q}`;
  };

  return (
    <div className="page">
      <h1>My bets</h1>
      <div className="table-wrap panel">
        <table>
          <thead><tr><th>Game</th><th>Time</th><th>Bet</th><th>Multiplier</th><th>Payout</th><th></th></tr></thead>
          <tbody>
            {bets.map((b) => (
              <tr key={b.id}>
                <td>{gameLabel(b.game, slots)}</td>
                <td>{new Date(b.created_at).toLocaleString()}</td>
                <td className="money">{formatMoney(b.amount)}</td>
                <td>{Number(b.multiplier).toFixed(2)}×</td>
                <td className={`money ${BigInt(b.payout) > 0n ? 'pos' : ''}`}>{formatMoney(b.payout)}</td>
                <td><button className="link" onClick={() => void open(b.id)}>Details</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {bets.length === 0 && <p className="muted">No bets yet.</p>}
      </div>
      {detail && (
        <div className="panel">
          <h2>Bet #{detail.id}</h2>
          <dl className="kv">
            <dt>Server seed hash</dt><dd className="mono small">{detail.server_seed_hash}</dd>
            <dt>Server seed</dt><dd className="mono small">{detail.server_seed ?? 'Hidden until you rotate seeds'}</dd>
            <dt>Client seed</dt><dd className="mono small">{detail.client_seed}</dd>
            <dt>Nonce</dt><dd className="mono">{detail.nonce}</dd>
            <dt>Result</dt><dd className="mono small">{JSON.stringify(detail.result)}</dd>
          </dl>
          {detail.server_seed ? <Link className="btn btn-blue" to={verifyLink(detail)}>Verify this bet</Link> : <Link to="/fairness">Rotate seeds to verify</Link>}
        </div>
      )}
    </div>
  );
}

export function Responsible() {
  return (
    <div className="page narrow">
      <h1>Responsible gaming</h1>
      <div className="panel prose">
        <p>Gambling should be entertainment. Only play with money you can afford to lose, and never chase losses.</p>
        <ul>
          <li>Set daily deposit and loss limits in <Link to="/account">Account</Link>.</li>
          <li>Take a break with self-exclusion, from 24 hours up to permanently.</li>
          <li>Every game shows its return to player (RTP). Over time the house always keeps a share.</li>
          <li>You must be 18 or older, and gambling must be legal where you live.</li>
        </ul>
        <p>If gambling stops being fun, talk to someone. Free, confidential support is available from national problem-gambling helplines in most countries.</p>
      </div>
    </div>
  );
}
