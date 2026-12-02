import { useState, type ReactNode } from 'react';
import { formatMoney, parseMoney } from '@dh/shared';
import { ApiError } from '../api';
import { useSession } from '../store';

/** Stake input with ½ / 2× shortcuts, plus the main action button. */
export function BetPanel(props: {
  amount: string;
  setAmount: (v: string) => void;
  onBet: () => Promise<void>;
  label?: string;
  disabled?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const s = useSession();
  const [busy, setBusy] = useState(false);
  const cents = parseMoney(props.amount);

  const scale = (f: number) => {
    const v = cents ?? 0n;
    const next = f > 1 ? v * 2n : v / 2n;
    props.setAmount((Number(next < 10n ? 10n : next) / 100).toFixed(2));
  };

  async function go() {
    if (!s.user) return s.openModal('login');
    setBusy(true);
    try {
      await props.onBet();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'insufficient_balance') s.openModal('wallet');
      s.toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bet-panel">
      <label className="field">
        <span>Bet amount</span>
        <div className="amount-row">
          <span className="prefix">$</span>
          <input inputMode="decimal" value={props.amount} onChange={(e) => props.setAmount(e.target.value)} aria-label="Bet amount in dollars" />
          <button type="button" onClick={() => scale(0.5)}>½</button>
          <button type="button" onClick={() => scale(2)}>2×</button>
        </div>
      </label>
      {props.children}
      <button className="btn btn-green btn-block btn-bet" onClick={go} disabled={busy || props.disabled || cents === null}>
        {s.user ? props.label ?? 'Bet' : 'Log in to play'}
      </button>
      {props.footer}
      {s.user && <p className="muted small">Balance {formatMoney(s.balance)}</p>}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button type="button" key={String(o)} role="radio" aria-checked={o === value} className={o === value ? 'on' : ''} onClick={() => onChange(o)}>
            {String(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SeedFooter({ hash, nonce }: { hash?: string; nonce?: string | number }) {
  if (!hash) return null;
  return (
    <p className="muted small seed-foot" title={hash}>
      Server seed hash {hash.slice(0, 10)}… · nonce {String(nonce)}
    </p>
  );
}
