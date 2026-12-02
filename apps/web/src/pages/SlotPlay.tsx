import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatMoney, parseMoney, payoutFor, type SlotConfig, type SlotSymbol, type SpinOutcome, type SpinRound } from '@dh/shared';
import { get, post } from '../api';
import { useSession } from '../store';
import { Modal } from '../components/Layout';
import { slotVars } from '../components/Cards';
import { SeedFooter } from '../components/BetPanel';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const posKey = (reel: number, row: number) => `${reel}:${row}`;

interface SlotInfo { slot: SlotConfig; payScale: number; stats?: { rtp: number; hitRate: number; freeSpinRate: number }; features: string[] }

function Cell({ sym, mult, win, spinning }: { sym?: SlotSymbol; mult: number; win: boolean; spinning: boolean }) {
  if (!sym) return <div className="cell" />;
  return (
    <div className={`cell kind-${sym.kind} ${win ? 'win' : ''} ${spinning ? 'blur' : ''}`}>
      <span className={sym.kind === 'low' ? 'low-glyph' : 'glyph'}>{sym.glyph}</span>
      {sym.kind === 'wild' && <span className="badge wild-badge">WILD</span>}
      {mult > 0 && <span className="badge mult-badge">×{mult}</span>}
    </div>
  );
}

export function SlotPlay() {
  const { slug = '' } = useParams();
  const s = useSession();
  const [info, setInfo] = useState<SlotInfo | null>(null);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('1.00');
  const [grid, setGrid] = useState<string[][]>([]);
  const [mults, setMults] = useState<number[][]>([]);
  const [spinningReels, setSpinningReels] = useState<boolean[]>([]);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState('');
  const [winText, setWinText] = useState('');
  const [fs, setFs] = useState<{ index: number; total: number; win: bigint } | null>(null);
  const [turbo, setTurbo] = useState(false);
  const [auto, setAuto] = useState(0);
  const [showPays, setShowPays] = useState(false);
  const [lastBet, setLastBet] = useState<{ hash: string; nonce: string } | null>(null);
  const stopAuto = useRef(false);

  useEffect(() => {
    setInfo(null);
    get(`/slots/${slug}`).then(setInfo).catch((e) => setError(e.message));
  }, [slug]);

  const cfg = info?.slot;
  const byId = useMemo(() => new Map(cfg?.symbols.map((x) => [x.id, x]) ?? []), [cfg]);

  const randomGrid = useCallback(() => {
    if (!cfg) return [];
    const ids = cfg.symbols.filter((x) => x.kind === 'low' || x.kind === 'high').map((x) => x.id);
    return Array.from({ length: cfg.reels }, () => Array.from({ length: cfg.rows }, () => ids[Math.floor(Math.random() * ids.length)]!));
  }, [cfg]);

  useEffect(() => {
    if (cfg) {
      setGrid(randomGrid());
      setMults(Array.from({ length: cfg.reels }, () => Array(cfg.rows).fill(0)));
      setSpinningReels(Array(cfg.reels).fill(false));
    }
  }, [cfg, randomGrid]);

  const speed = turbo ? 0.35 : 1;

  /** Animate reels stopping onto the first step of a round, then play its tumbles. */
  async function playRound(round: SpinRound, stake: bigint, quick = false) {
    if (!cfg) return 0n;
    setHighlight(new Set());
    setSpinningReels(Array(cfg.reels).fill(true));
    const tick = setInterval(() => setGrid((g) => g.map((col, i) => (spinningRef.current[i] ? randomGrid()[i]! : col))), 70);
    spinningRef.current = Array(cfg.reels).fill(true);
    await sleep((quick ? 250 : 450) * speed);
    const first = round.steps[0]!;
    for (let r = 0; r < cfg.reels; r++) {
      spinningRef.current[r] = false;
      setGrid((g) => g.map((col, i) => (i === r ? first.grid[r]! : col)));
      setMults((m) => m.map((col, i) => (i === r ? first.mults[r]! : col)));
      setSpinningReels((sr) => sr.map((v, i) => (i === r ? false : v)));
      await sleep((quick ? 60 : 130) * speed);
    }
    clearInterval(tick);
    let roundWin = 0n;
    for (let i = 0; i < round.steps.length; i++) {
      const st = round.steps[i]!;
      setGrid(st.grid);
      setMults(st.mults);
      if (st.wins.length) {
        setHighlight(new Set(st.wins.flatMap((w) => w.positions.map((p) => posKey(p.reel, p.row)))));
        roundWin += payoutFor(stake, st.win);
        setWinText(`${formatMoney(roundWin)}`);
        await sleep(750 * speed);
        setHighlight(new Set());
        if (i < round.steps.length - 1) await sleep(200 * speed);
      }
    }
    if (round.appliedMultiplier > 1 && round.win > 0) {
      setBanner(`×${round.appliedMultiplier} multiplier!`);
      await sleep(900 * speed);
      setBanner('');
    }
    return payoutFor(stake, round.win);
  }
  const spinningRef = useRef<boolean[]>([]);

  async function spinOnce(): Promise<boolean> {
    if (!cfg) return false;
    const stake = parseMoney(amount);
    if (stake === null) throw new Error('Enter a valid amount.');
    setWinText('');
    let res: { bet: any; result: SpinOutcome; balance: string };
    try {
      res = await post(`/slots/${slug}/spin`, { amount });
    } catch (e) {
      if ((e as { code?: string }).code === 'insufficient_balance') s.openModal('wallet');
      throw e;
    }
    setLastBet({ hash: res.bet.serverSeedHash, nonce: res.bet.nonce });
    const out = res.result;
    await playRound(out.base, stake);
    if (out.freeSpinsAwarded > 0) {
      setBanner(`${out.freeSpinsAwarded} FREE SPINS`);
      await sleep(1400 * speed);
      setBanner('');
      let fsWin = 0n;
      for (let i = 0; i < out.freeSpins.length; i++) {
        setFs({ index: i + 1, total: out.freeSpinsAwarded, win: fsWin });
        fsWin += await playRound(out.freeSpins[i]!, stake, true);
        setFs({ index: i + 1, total: out.freeSpinsAwarded, win: fsWin });
        await sleep(150 * speed);
      }
      await sleep(600 * speed);
      setFs(null);
    }
    const payout = BigInt(res.bet.payout);
    if (payout > 0n) {
      const x = Number(res.bet.multiplier);
      setBanner(x >= 50 ? `MEGA WIN ${formatMoney(payout)}` : x >= 10 ? `BIG WIN ${formatMoney(payout)}` : '');
      setWinText(`Win ${formatMoney(payout)}`);
      if (x >= 10) setTimeout(() => setBanner(''), 2200 * speed);
    }
    if (out.capped) s.toast(`Max win of ${cfg.maxWin}× reached!`);
    s.setBalance(res.balance);
    return out.freeSpinsAwarded > 0;
  }

  async function run(count: number) {
    if (!s.user) return s.openModal('login');
    setBusy(true);
    stopAuto.current = false;
    try {
      for (let i = 0; i < count && !stopAuto.current; i++) {
        setAuto(count > 1 ? count - i : 0);
        const feature = await spinOnce();
        if (feature && count > 1) break; // stop autoplay on a feature
        if (count > 1) await sleep(300 * speed);
      }
    } catch (e) {
      s.toast((e as Error).message, 'err');
    } finally {
      setAuto(0);
      setBusy(false);
    }
  }

  if (error) return <div className="page"><p className="error">{error}</p><Link to="/slots">Back to slots</Link></div>;
  if (!cfg || !info) return <div className="page"><p className="muted">Loading…</p></div>;
  const st = cfg.style;

  return (
    <div className="page">
      <div className="slot-head">
        <div>
          <h1>{cfg.name}</h1>
          <p className="muted">{cfg.tagline} · {cfg.studio}</p>
        </div>
        <div className="tag-row">
          <span className="tag">{cfg.reels}×{cfg.rows}</span>
          <span className="tag">{cfg.volatility} volatility</span>
          <span className="tag">RTP {(cfg.targetRtp * 100).toFixed(1)}%</span>
          <span className="tag">Max {cfg.maxWin.toLocaleString()}×</span>
        </div>
      </div>

      <div className={`machine frame-${st.frame} tile-${st.tile} pattern-${st.pattern} font-${st.font}`} style={slotVars(st)}>
        <div className="machine-title">{cfg.name}</div>
        <div className="reels" style={{ gridTemplateColumns: `repeat(${cfg.reels}, 1fr)`, aspectRatio: `${cfg.reels} / ${cfg.rows}` }}>
          {grid.map((col, reel) => (
            <div key={reel} className="reel" style={{ gridTemplateRows: `repeat(${cfg.rows}, 1fr)` }}>
              {col.map((id, row) => (
                <Cell key={row} sym={byId.get(id)} mult={mults[reel]?.[row] ?? 0} win={highlight.has(posKey(reel, row))} spinning={!!spinningReels[reel]} />
              ))}
            </div>
          ))}
        </div>
        {banner && <div className="banner">{banner}</div>}
        {fs && (
          <div className="fs-bar">
            Free spin {fs.index} / {fs.total} · {formatMoney(fs.win)}
          </div>
        )}
        <div className="win-line" aria-live="polite">{winText || ' '}</div>
      </div>

      <div className="slot-controls">
        <div className="amount-row">
          <span className="prefix">$</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy} aria-label="Bet amount in dollars" />
          {['0.20', '1.00', '5.00'].map((v) => (
            <button key={v} type="button" onClick={() => setAmount(v)} disabled={busy}>${v}</button>
          ))}
        </div>
        <button className="btn btn-green spin-btn" disabled={busy} onClick={() => void run(1)} aria-label="Spin">
          {busy && auto === 0 ? '…' : 'SPIN'}
        </button>
        {auto > 0 ? (
          <button className="btn btn-ghost" onClick={() => (stopAuto.current = true)}>Stop ({auto})</button>
        ) : (
          <select className="auto-select" disabled={busy} value="" onChange={(e) => e.target.value && void run(Number(e.target.value))} aria-label="Autoplay">
            <option value="">Autoplay</option>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} spins</option>)}
          </select>
        )}
        <label className="check inline">
          <input type="checkbox" checked={turbo} onChange={(e) => setTurbo(e.target.checked)} /> Turbo
        </label>
        <button className="btn btn-ghost" onClick={() => setShowPays(true)}>Paytable</button>
      </div>
      <SeedFooter hash={lastBet?.hash} nonce={lastBet?.nonce} />

      {showPays && <Paytable info={info} onClose={() => setShowPays(false)} />}
    </div>
  );
}

function Paytable({ info, onClose }: { info: SlotInfo; onClose: () => void }) {
  const cfg = info.slot;
  const paying = cfg.symbols.filter((x) => x.kind === 'high' || x.kind === 'low' || (x.kind === 'wild' && cfg.mode === 'lines'));
  const fmt = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const divisor = cfg.mode === 'lines' ? cfg.lines!.length : cfg.mode === 'ways' ? 20 : 1;
  const columns =
    cfg.mode === 'cluster'
      ? [`${cfg.clusterMin}–${cfg.clusterMin! + 1}`, `${cfg.clusterMin! + 2}–${cfg.clusterMin! + 3}`, `${cfg.clusterMin! + 4}+`]
      : Array.from({ length: cfg.reels - 2 }, (_, i) => `${i + 3} in a row`);
  const f = cfg.features;
  return (
    <Modal title={`${cfg.name} paytable`} onClose={onClose} wide>
      <p className="muted">
        Wins are shown as multiples of your total bet{cfg.mode === 'lines' ? ' per line' : cfg.mode === 'ways' ? ' per way' : ''}.
      </p>
      <table className="paytable">
        <thead>
          <tr><th>Symbol</th>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {paying.map((sym) => {
            const vals = cfg.mode === 'cluster' ? sym.pays : cfg.reels === 3 ? [sym.pays[3]!] : sym.pays.slice(3);
            return (
              <tr key={sym.id}>
                <td className="pt-sym">{sym.glyph}{sym.kind === 'wild' && <small> wild</small>}</td>
                {vals.map((v, i) => <td key={i}>{fmt((v * info.payScale) / divisor)}×</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3>Features</h3>
      <ul className="feature-list">
        {info.features.map((x) => <li key={x}>{x}</li>)}
        <li>{f.freeSpins.scatters}+ {cfg.symbols.find((x) => x.kind === 'scatter')?.glyph} scatters award {f.freeSpins.spins} free spins (+2 per extra scatter, +{f.freeSpins.retrigger} on retrigger, max 50).</li>
        {f.wildMultipliers && <li>Wilds carry multipliers ({[...new Set(f.wildMultipliers)].join(', ')}×); multipliers on a line add up.</li>}
        {f.stickyWilds && <li>Wilds stick in place for the rest of the free spins.</li>}
        {f.cascade && <li>Winning symbols vanish and new ones tumble in until no wins remain.</li>}
        {f.orbs && <li>{cfg.symbols.find((x) => x.kind === 'orb')?.glyph} orbs ({[...new Set(f.orbs)].join(', ')}×) multiply a tumble sequence's win; in free spins they add to a growing total multiplier.</li>}
        <li>Maximum win {cfg.maxWin.toLocaleString()}× the bet per spin, including free spins.</li>
      </ul>
      {info.stats && (
        <p className="muted small">
          Target RTP {(cfg.targetRtp * 100).toFixed(1)}%. Simulated: {(info.stats.rtp * 100).toFixed(2)}% RTP, hit rate {(info.stats.hitRate * 100).toFixed(1)}%, free spins about 1 in {Math.round(1 / Math.max(info.stats.freeSpinRate, 1e-6))} spins.
        </p>
      )}
    </Modal>
  );
}
