/**
 * Data-driven slot engine. One engine runs all 100 slots; each SlotConfig picks the
 * layout, pay mode (paylines / ways / cluster-anywhere), symbols and features.
 * The whole outcome, including every free spin, is derived from one provably fair
 * float stream, so a single (serverSeed, clientSeed, nonce) reproduces the full bet.
 */
import type { FloatStream } from '../fair.js';
import type { Pos, SlotConfig, SlotSymbol, SlotWin, SpinOutcome, SpinRound, SpinStep } from './types.js';

const WAYS_NORM = 20;
const MAX_CASCADES = 40;
export const MAX_FREE_SPINS = 50;

interface Prepared {
  cfg: SlotConfig;
  byId: Map<string, SlotSymbol>;
  cumulative: number[];
  total: number;
  wild?: SlotSymbol;
  paying: SlotSymbol[];
}

const prepared = new WeakMap<SlotConfig, Prepared>();
function prep(cfg: SlotConfig): Prepared {
  let p = prepared.get(cfg);
  if (p) return p;
  let acc = 0;
  const cumulative = cfg.symbols.map((s) => (acc += s.weight));
  p = {
    cfg,
    byId: new Map(cfg.symbols.map((s) => [s.id, s])),
    cumulative,
    total: acc,
    wild: cfg.symbols.find((s) => s.kind === 'wild'),
    paying: cfg.symbols.filter((s) => s.kind === 'low' || s.kind === 'high'),
  };
  prepared.set(cfg, p);
  return p;
}

function pickIndex(next: FloatStream, cumulative: number[], total: number): number {
  const r = next() * total;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (r < (cumulative[mid] as number)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function pickFrom(next: FloatStream, values: number[]): number {
  return values[Math.floor(next() * values.length)] as number;
}

/** Draw one symbol (and its attached multiplier, if any). */
function draw(p: Prepared, next: FloatStream): [string, number] {
  const sym = p.cfg.symbols[pickIndex(next, p.cumulative, p.total)] as SlotSymbol;
  let mult = 0;
  if (sym.kind === 'wild' && p.cfg.features.wildMultipliers) mult = pickFrom(next, p.cfg.features.wildMultipliers);
  if (sym.kind === 'orb' && p.cfg.features.orbs) mult = pickFrom(next, p.cfg.features.orbs);
  return [sym.id, mult];
}

const key = (reel: number, row: number) => reel * 64 + row;

function evaluateLines(p: Prepared, grid: string[][], mults: number[][], scale: number): SlotWin[] {
  const { cfg, byId } = p;
  const lines = cfg.lines ?? [];
  const wins: SlotWin[] = [];
  lines.forEach((line, li) => {
    let base: SlotSymbol | undefined;
    let len = 0;
    let wildMult = 0;
    const positions: Pos[] = [];
    for (let reel = 0; reel < cfg.reels; reel++) {
      const row = line[reel] as number;
      const sym = byId.get(grid[reel]![row]!)!;
      if (sym.kind === 'wild') {
        len++;
        positions.push({ reel, row });
        const m = mults[reel]![row]!;
        wildMult += m;
        continue;
      }
      if (sym.kind !== 'low' && sym.kind !== 'high') break;
      if (!base) base = sym;
      else if (sym.id !== base.id) break;
      len++;
      positions.push({ reel, row });
    }
    const paySym = base ?? p.wild;
    if (!paySym) return;
    // Wilds substitute for the first paying symbol; a line of only wilds pays as the wild.
    const pay = (paySym.pays[len] ?? 0);
    if (pay <= 0) return;
    const m = (pay * scale * Math.max(1, wildMult)) / lines.length;
    wins.push({ symbol: paySym.id, count: len, line: li, positions, multiplier: m });
  });
  return wins;
}

function evaluateWays(p: Prepared, grid: string[][], scale: number): SlotWin[] {
  const { cfg, byId } = p;
  const wins: SlotWin[] = [];
  for (const s of p.paying) {
    let ways = 1;
    let len = 0;
    const positions: Pos[] = [];
    for (let reel = 0; reel < cfg.reels; reel++) {
      let n = 0;
      for (let row = 0; row < cfg.rows; row++) {
        const id = grid[reel]![row]!;
        if (id === s.id || byId.get(id)!.kind === 'wild') {
          n++;
          positions.push({ reel, row });
        }
      }
      if (n === 0) break;
      ways *= n;
      len++;
    }
    const pay = s.pays[len] ?? 0;
    if (pay <= 0) continue;
    // Drop positions from the reel that broke the run (they were never counted).
    const valid = positions.filter((q) => q.reel < len);
    wins.push({ symbol: s.id, count: len, ways, positions: valid, multiplier: (pay * ways * scale) / WAYS_NORM });
  }
  return wins;
}

function evaluateCluster(p: Prepared, grid: string[][], scale: number): SlotWin[] {
  const { cfg } = p;
  const min = cfg.clusterMin ?? 8;
  const found = new Map<string, Pos[]>();
  for (let reel = 0; reel < cfg.reels; reel++)
    for (let row = 0; row < cfg.rows; row++) {
      const id = grid[reel]![row]!;
      const list = found.get(id);
      if (list) list.push({ reel, row });
      else found.set(id, [{ reel, row }]);
    }
  const wins: SlotWin[] = [];
  for (const s of p.paying) {
    const positions = found.get(s.id);
    if (!positions || positions.length < min) continue;
    const n = positions.length;
    const tier = n >= min + 4 ? 2 : n >= min + 2 ? 1 : 0;
    wins.push({ symbol: s.id, count: n, positions, multiplier: (s.pays[tier] ?? 0) * scale });
  }
  return wins;
}

interface RoundState {
  inFreeSpins: boolean;
  sticky: Map<number, number>;
  globalMultiplier: number;
}

function cloneGrid<T>(g: T[][]): T[][] {
  return g.map((c) => c.slice());
}

function playRound(p: Prepared, next: FloatStream, scale: number, state: RoundState): SpinRound {
  const { cfg } = p;
  const grid: string[][] = [];
  const mults: number[][] = [];
  for (let reel = 0; reel < cfg.reels; reel++) {
    grid.push([]);
    mults.push([]);
    for (let row = 0; row < cfg.rows; row++) {
      const [id, m] = draw(p, next);
      grid[reel]!.push(id);
      mults[reel]!.push(m);
    }
  }
  if (state.inFreeSpins && p.wild)
    for (const [k, m] of state.sticky) {
      const reel = Math.floor(k / 64);
      const row = k % 64;
      grid[reel]![row] = p.wild.id;
      mults[reel]![row] = m;
    }

  const steps: SpinStep[] = [];
  if (cfg.mode === 'cluster') {
    for (let c = 0; c < MAX_CASCADES; c++) {
      const wins = evaluateCluster(p, grid, scale);
      const win = wins.reduce((s, w) => s + w.multiplier, 0);
      steps.push({ grid: cloneGrid(grid), mults: cloneGrid(mults), wins, win });
      if (!wins.length || !cfg.features.cascade) break;
      const remove = new Set(wins.flatMap((w) => w.positions.map((q) => key(q.reel, q.row))));
      for (let reel = 0; reel < cfg.reels; reel++) {
        const keptIds: string[] = [];
        const keptMults: number[] = [];
        for (let row = 0; row < cfg.rows; row++)
          if (!remove.has(key(reel, row))) {
            keptIds.push(grid[reel]![row]!);
            keptMults.push(mults[reel]![row]!);
          }
        const missing = cfg.rows - keptIds.length;
        const newIds: string[] = [];
        const newMults: number[] = [];
        for (let i = 0; i < missing; i++) {
          const [id, m] = draw(p, next);
          newIds.push(id);
          newMults.push(m);
        }
        grid[reel] = [...newIds, ...keptIds];
        mults[reel] = [...newMults, ...keptMults];
      }
    }
  } else {
    const wins = cfg.mode === 'lines' ? evaluateLines(p, grid, mults, scale) : evaluateWays(p, grid, scale);
    steps.push({ grid: cloneGrid(grid), mults: cloneGrid(mults), wins, win: wins.reduce((s, w) => s + w.multiplier, 0) });
  }

  const finalGrid = steps[steps.length - 1]!.grid;
  const finalMults = steps[steps.length - 1]!.mults;
  let scatters = 0;
  let orbSum = 0;
  for (let reel = 0; reel < cfg.reels; reel++)
    for (let row = 0; row < cfg.rows; row++) {
      const kind = p.byId.get(finalGrid[reel]![row]!)!.kind;
      if (kind === 'scatter') scatters++;
      if (kind === 'orb') orbSum += finalMults[reel]![row]!;
      if (kind === 'wild' && state.inFreeSpins && cfg.features.stickyWilds)
        state.sticky.set(key(reel, row), finalMults[reel]![row]!);
    }

  let win = steps.reduce((s, st) => s + st.win, 0);
  let appliedMultiplier = 1;
  if (win > 0 && cfg.features.orbs) {
    if (state.inFreeSpins) {
      state.globalMultiplier += orbSum;
      appliedMultiplier = Math.max(1, state.globalMultiplier);
    } else if (orbSum > 0) appliedMultiplier = orbSum;
    win *= appliedMultiplier;
  }
  return { steps, appliedMultiplier, win, scatters };
}

/**
 * Play one paid spin. `payScale` comes from offline calibration and scales every raw pay so
 * the slot returns its target RTP; it is fixed per slot and published with the config.
 */
export function spinSlot(cfg: SlotConfig, next: FloatStream, payScale: number, opts: { uncapped?: boolean } = {}): SpinOutcome {
  const p = prep(cfg);
  const fs = cfg.features.freeSpins;
  const state: RoundState = { inFreeSpins: false, sticky: new Map(), globalMultiplier: 0 };
  const base = playRound(p, next, payScale, state);
  let total = base.win;
  const cap = opts.uncapped ? Infinity : cfg.maxWin;

  let awarded = base.scatters >= fs.scatters ? fs.spins + (base.scatters - fs.scatters) * 2 : 0;
  awarded = Math.min(awarded, MAX_FREE_SPINS);
  const freeSpins: SpinRound[] = [];
  if (awarded > 0) {
    state.inFreeSpins = true;
    let remaining = awarded;
    while (remaining > 0 && freeSpins.length < MAX_FREE_SPINS && total < cap) {
      remaining--;
      const r = playRound(p, next, payScale, state);
      freeSpins.push(r);
      total += r.win;
      if (r.scatters >= fs.scatters) {
        const extra = Math.min(fs.retrigger, MAX_FREE_SPINS - awarded);
        remaining += extra;
        awarded += extra;
      }
    }
  }
  const capped = total >= cap;
  const multiplier = Math.floor(Math.min(total, cap) * 10000) / 10000;
  return { base, freeSpins, freeSpinsAwarded: awarded, multiplier, capped };
}
