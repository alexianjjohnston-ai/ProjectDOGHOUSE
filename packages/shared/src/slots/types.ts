export type SymbolKind = 'low' | 'high' | 'wild' | 'scatter' | 'orb';
export type SlotMode = 'lines' | 'ways' | 'cluster';
export type Volatility = 'low' | 'medium' | 'high' | 'extreme';

export interface SlotSymbol {
  id: string;
  glyph: string;
  kind: SymbolKind;
  /** Relative chance of landing in any cell. */
  weight: number;
  /**
   * Raw pays before calibration. lines/ways: index = run length (0..reels).
   * cluster: index 0/1/2 = small/medium/large count tier.
   */
  pays: number[];
}

export interface SlotStyle {
  bgFrom: string;
  bgTo: string;
  accent: string;
  frame: 'wood' | 'neon' | 'gold' | 'glass' | 'stone' | 'candy' | 'metal' | 'paper';
  tile: 'rounded' | 'circle' | 'square' | 'diamond';
  pattern: 'dots' | 'stripes' | 'rays' | 'grid' | 'waves' | 'none';
  font: 'display' | 'serif' | 'mono' | 'rounded' | 'condensed';
  lowStyle: 'cards' | 'suits' | 'numbers';
}

export interface SlotFeatures {
  freeSpins: { scatters: number; spins: number; retrigger: number };
  /** Lines mode: wilds land carrying one of these multipliers; multipliers on a line add up. */
  wildMultipliers?: number[];
  /** Wilds stay in place for the rest of the free spins. */
  stickyWilds?: boolean;
  /** Cluster mode: winning symbols are removed and new ones fall in. */
  cascade?: boolean;
  /** Cluster mode: orb values multiply a tumble's win (and accumulate during free spins). */
  orbs?: number[];
}

export interface SlotConfig {
  slug: string;
  name: string;
  tagline: string;
  studio: string;
  reels: number;
  rows: number;
  mode: SlotMode;
  lines?: number[][];
  /** Cluster mode: minimum count of one symbol anywhere to pay, plus tier steps. */
  clusterMin?: number;
  symbols: SlotSymbol[];
  features: SlotFeatures;
  volatility: Volatility;
  maxWin: number;
  targetRtp: number;
  style: SlotStyle;
}

export interface Pos { reel: number; row: number }

export interface SlotWin {
  symbol: string;
  count: number;
  /** Paylines: line index. Ways: number of ways. Cluster: undefined. */
  line?: number;
  ways?: number;
  positions: Pos[];
  multiplier: number;
}

export interface SpinStep {
  /** grid[reel][row] = symbol id */
  grid: string[][];
  /** Per-cell multiplier (wild multipliers or orb values), 0 when none. */
  mults: number[][];
  wins: SlotWin[];
  /** Win of this step, as a multiple of the bet. */
  win: number;
}

export interface SpinRound {
  steps: SpinStep[];
  /** Orb/global multiplier applied to this round's win (cluster mode). */
  appliedMultiplier: number;
  win: number;
  scatters: number;
}

export interface SpinOutcome {
  base: SpinRound;
  freeSpins: SpinRound[];
  freeSpinsAwarded: number;
  /** Total win as a multiple of the bet (after the max-win cap). */
  multiplier: number;
  capped: boolean;
}
