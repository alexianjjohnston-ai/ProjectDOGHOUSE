import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { formatMoney, type SlotStyle } from '@dh/shared';
import { get } from '../api';

export interface SlotSummary {
  slug: string; name: string; tagline: string; studio: string; reels: number; rows: number; mode: string;
  volatility: string; maxWin: number; rtp: number; features: string[]; style: SlotStyle; cover?: string;
}

let slotCache: Promise<SlotSummary[]> | null = null;
export function useSlots(): SlotSummary[] | null {
  const [slots, setSlots] = useState<SlotSummary[] | null>(null);
  useEffect(() => {
    slotCache ??= get('/slots').then((r) => r.slots);
    slotCache.then(setSlots).catch(() => (slotCache = null));
  }, []);
  return slots;
}

export function slotVars(style: SlotStyle): CSSProperties {
  return { '--from': style.bgFrom, '--to': style.bgTo, '--accent': style.accent } as CSSProperties;
}

export function SlotCard({ s }: { s: SlotSummary }) {
  return (
    <Link to={`/slots/${s.slug}`} className={`game-card slot-cover pattern-${s.style.pattern} font-${s.style.font}`} style={slotVars(s.style)}>
      <span className="cover-glyph" aria-hidden>{s.cover}</span>
      <span className="cover-title">{s.name}</span>
      <span className="cover-tag">{s.volatility}</span>
    </Link>
  );
}

export const ORIGINAL_ART: Record<string, { glyph: string; from: string; to: string }> = {
  dice: { glyph: '🎲', from: '#1e3a8a', to: '#3b82f6' },
  limbo: { glyph: '🚀', from: '#7c2d12', to: '#f97316' },
  plinko: { glyph: '🔻', from: '#831843', to: '#ec4899' },
  mines: { glyph: '💣', from: '#14532d', to: '#22c55e' },
  keno: { glyph: '🔢', from: '#4c1d95', to: '#8b5cf6' },
  wheel: { glyph: '🎡', from: '#713f12', to: '#eab308' },
  coinflip: { glyph: '🪙', from: '#0c4a6e', to: '#06b6d4' },
};

export function OriginalCard({ id, name }: { id: string; name: string }) {
  const art = ORIGINAL_ART[id]!;
  return (
    <Link to={`/originals/${id}`} className="game-card original-cover" style={{ '--from': art.from, '--to': art.to } as CSSProperties}>
      <span className="cover-glyph" aria-hidden>{art.glyph}</span>
      <span className="cover-title">{name}</span>
      <span className="cover-tag">Original</span>
    </Link>
  );
}

export function gameLabel(game: string, slots: SlotSummary[] | null): string {
  if (game.startsWith('slot:')) return slots?.find((s) => s.slug === game.slice(5))?.name ?? game.slice(5);
  return game[0]!.toUpperCase() + game.slice(1);
}

export function LiveWins() {
  const [bets, setBets] = useState<any[]>([]);
  const slots = useSlots();
  useEffect(() => {
    let alive = true;
    const load = () => get('/bets/recent').then((r) => alive && setBets(r.bets)).catch(() => {});
    load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const wins = bets.filter((b) => BigInt(b.payout) > 0n).slice(0, 14);
  return (
    <section>
      <div className="section-head">
        <h2><span className="live-dot" /> Live wins</h2>
      </div>
      {wins.length === 0 ? (
        <p className="muted">No wins yet. Be the first.</p>
      ) : (
        <div className="live-strip">
          {wins.map((b) => (
            <div key={b.id} className="live-card">
              <span className="live-game">{gameLabel(b.game, slots)}</span>
              <span className="live-user">{b.username}</span>
              <span className="money pos">{formatMoney(b.payout)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
