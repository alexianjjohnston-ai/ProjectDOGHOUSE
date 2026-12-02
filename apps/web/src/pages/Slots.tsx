import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlotCard, useSlots } from '../components/Cards';

const MODES = [['', 'All types'], ['lines', 'Paylines'], ['ways', 'Ways'], ['cluster', 'Pay anywhere']] as const;
const VOLS = [['', 'Any volatility'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['extreme', 'Extreme']] as const;

export function Slots() {
  const slots = useSlots();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const mode = params.get('mode') ?? '';
  const vol = params.get('vol') ?? '';
  const layout = params.get('layout') ?? '';

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const list = useMemo(
    () =>
      (slots ?? []).filter(
        (s) =>
          (!q || `${s.name} ${s.tagline}`.toLowerCase().includes(q.toLowerCase())) &&
          (!mode || s.mode === mode) &&
          (!vol || s.volatility === vol) &&
          (!layout || `${s.reels}x${s.rows}` === layout),
      ),
    [slots, q, mode, vol, layout],
  );
  const layouts = useMemo(() => [...new Set((slots ?? []).map((s) => `${s.reels}x${s.rows}`))].sort(), [slots]);

  return (
    <div className="page">
      <h1>Slots</h1>
      <div className="filters">
        <input className="search" placeholder="Search slots" value={q} onChange={(e) => set('q', e.target.value)} aria-label="Search slots" />
        <select value={mode} onChange={(e) => set('mode', e.target.value)} aria-label="Pay type">
          {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={vol} onChange={(e) => set('vol', e.target.value)} aria-label="Volatility">
          {VOLS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={layout} onChange={(e) => set('layout', e.target.value)} aria-label="Grid size">
          <option value="">Any grid</option>
          {layouts.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>
      <p className="muted">{slots ? `${list.length} of ${slots.length} slots` : 'Loading…'}</p>
      <div className="card-grid">
        {list.map((s) => <SlotCard key={s.slug} s={s} />)}
      </div>
    </div>
  );
}
