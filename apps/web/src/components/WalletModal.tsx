import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '@dh/shared';
import { get, post } from '../api';
import { useSession } from '../store';
import { Modal } from './Layout';

type Tab = 'deposit' | 'withdraw' | 'history';

export function WalletModal() {
  const s = useSession();
  const [tab, setTab] = useState<Tab>('deposit');
  const [amount, setAmount] = useState('100');
  const [dest, setDest] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<{ provider: string; enabled: boolean } | null>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);

  useEffect(() => {
    get('/wallet').then((w) => setInfo(w.payments));
  }, []);
  useEffect(() => {
    if (tab === 'history') {
      get('/wallet/ledger').then((r) => setLedger(r.entries));
      get('/wallet/withdrawals').then((r) => setWithdrawals(r.withdrawals));
    }
  }, [tab]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (tab === 'deposit') {
        const r = await post('/wallet/deposit', { amount });
        if (r.balance) s.setBalance(r.balance);
        s.toast(`Deposited ${formatMoney(BigInt(Math.round(Number(amount) * 100)))}`);
      } else {
        const r = await post('/wallet/withdraw', { amount, destination: dest });
        s.setBalance(r.balance);
        s.toast('Withdrawal requested; it will be reviewed shortly.');
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Wallet" onClose={() => s.openModal(null)}>
      <div className="tabs">
        {(['deposit', 'withdraw', 'history'] as Tab[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      <p className="muted">Balance: <strong className="money">{formatMoney(s.balance)}</strong></p>
      {info?.provider === 'sandbox' && tab !== 'history' && (
        <p className="notice">Sandbox payments: no real money moves. Deposits are credited instantly for testing.</p>
      )}
      {info && !info.enabled && tab !== 'history' && <p className="notice">Payments are switched off on this server.</p>}
      {tab !== 'history' ? (
        <form className="form" onSubmit={submit}>
          <label>
            Amount (USD)
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} pattern="\d+(\.\d{1,2})?" required />
          </label>
          {tab === 'deposit' && (
            <div className="chip-row">
              {['10', '50', '100', '500'].map((v) => (
                <button type="button" key={v} className="chip" onClick={() => setAmount(v)}>${v}</button>
              ))}
            </div>
          )}
          {tab === 'withdraw' && (
            <>
              <label>
                Destination
                <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Payout account reference" required minLength={4} />
              </label>
              {s.user?.kycStatus !== 'verified' && <p className="notice">Withdrawals need a verified identity. Start verification in Account.</p>}
            </>
          )}
          {err && <p className="error">{err}</p>}
          <button className={`btn btn-block ${tab === 'deposit' ? 'btn-green' : 'btn-blue'}`} disabled={busy || !info?.enabled}>
            {tab === 'deposit' ? 'Deposit' : 'Request withdrawal'}
          </button>
        </form>
      ) : (
        <div className="history">
          <h3>Withdrawals</h3>
          {withdrawals.length === 0 && <p className="muted">None yet.</p>}
          {withdrawals.map((w) => (
            <div key={w.id} className="row-line">
              <span>{new Date(w.created_at).toLocaleString()}</span>
              <span className="money">{formatMoney(w.amount)}</span>
              <span className={`status ${w.status}`}>{w.status}</span>
            </div>
          ))}
          <h3>Ledger</h3>
          {ledger.map((l) => (
            <div key={l.id} className="row-line">
              <span>{new Date(l.created_at).toLocaleString()}</span>
              <span>{l.kind.replace('_', ' ')}</span>
              <span className={`money ${BigInt(l.amount) >= 0n ? 'pos' : 'neg'}`}>{formatMoney(l.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
