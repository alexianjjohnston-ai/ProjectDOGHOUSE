/**
 * House "originals": Dice, Limbo, Coinflip, Plinko, Keno, Wheel, Mines.
 * Every game takes a provably fair float stream and returns a multiplier of the stake.
 * Payout tables are generated from probabilities so each game returns exactly RTP (99%).
 */
import { pickDistinct, type FloatStream } from '../fair.js';
import { assert, binom, floorMult, RISKS, RTP, type Risk } from './common.js';

// ---------------------------------------------------------------- Dice
export interface DiceParams { target: number; direction: 'over' | 'under' }
export interface DiceResult { roll: number; win: boolean; multiplier: number; chance: number }

/** Roll is 0.00–99.99. "under T" wins on roll < T; "over T" wins on roll >= T. */
export function diceChance(p: DiceParams): number {
  return p.direction === 'under' ? p.target : 100 - p.target;
}
export function diceMultiplier(p: DiceParams): number {
  return floorMult((RTP * 100) / diceChance(p));
}
export function playDice(next: FloatStream, p: DiceParams): DiceResult {
  assert(p.direction === 'over' || p.direction === 'under', 'direction must be over or under');
  assert(Number.isFinite(p.target) && Math.abs(Math.round(p.target * 100) - p.target * 100) < 1e-9, 'target must have at most 2 decimals');
  const chance = diceChance(p);
  assert(chance >= 0.01 && chance <= 98, 'win chance must be between 0.01% and 98%');
  const roll = Math.floor(next() * 10000) / 100;
  const win = p.direction === 'under' ? roll < p.target : roll >= p.target;
  return { roll, win, multiplier: win ? diceMultiplier(p) : 0, chance };
}

// ---------------------------------------------------------------- Limbo
export interface LimboParams { target: number }
export interface LimboResult { result: number; win: boolean; multiplier: number }
export const LIMBO_MAX = 1_000_000;

/** P(result >= t) = RTP / t, so every target has the same expected value. */
export function playLimbo(next: FloatStream, p: LimboParams): LimboResult {
  assert(Number.isFinite(p.target) && p.target >= 1.01 && p.target <= LIMBO_MAX, `target must be 1.01–${LIMBO_MAX}`);
  const raw = RTP / (1 - next());
  const result = Math.min(LIMBO_MAX, Math.max(1, Math.floor(raw * 100) / 100));
  const win = raw >= p.target;
  return { result, win, multiplier: win ? floorMult(p.target) : 0 };
}

// ---------------------------------------------------------------- Coinflip
export interface CoinflipParams { side: 'heads' | 'tails' }
export interface CoinflipResult { outcome: 'heads' | 'tails'; win: boolean; multiplier: number }

export function playCoinflip(next: FloatStream, p: CoinflipParams): CoinflipResult {
  assert(p.side === 'heads' || p.side === 'tails', 'side must be heads or tails');
  const outcome = next() < 0.5 ? 'heads' : 'tails';
  const win = outcome === p.side;
  return { outcome, win, multiplier: win ? floorMult(RTP * 2) : 0 };
}

// ---------------------------------------------------------------- Plinko
export interface PlinkoParams { rows: number; risk: Risk }
export interface PlinkoResult { path: ('L' | 'R')[]; bucket: number; multiplier: number }
const PLINKO_BASE: Record<Risk, number> = { low: 1.22, medium: 1.55, high: 2.05 };
const plinkoCache = new Map<string, number[]>();

/** m(i) = a * base^|i - rows/2|, with `a` solved so the exact EV equals RTP, floored to 2dp. */
export function plinkoTable(rows: number, risk: Risk): number[] {
  const key = `${rows}:${risk}`;
  const hit = plinkoCache.get(key);
  if (hit) return hit;
  const base = PLINKO_BASE[risk];
  const shape = Array.from({ length: rows + 1 }, (_, i) => base ** Math.abs(i - rows / 2));
  const ev = shape.reduce((s, m, i) => s + (m * binom(rows, i)) / 2 ** rows, 0);
  const table = shape.map((m) => Math.floor(((m * RTP) / ev) * 100) / 100);
  plinkoCache.set(key, table);
  return table;
}
export function plinkoRtp(rows: number, risk: Risk): number {
  return plinkoTable(rows, risk).reduce((s, m, i) => s + (m * binom(rows, i)) / 2 ** rows, 0);
}
export function playPlinko(next: FloatStream, p: PlinkoParams): PlinkoResult {
  assert(Number.isInteger(p.rows) && p.rows >= 8 && p.rows <= 16, 'rows must be 8–16');
  assert(RISKS.includes(p.risk), 'risk must be low, medium or high');
  const path: ('L' | 'R')[] = [];
  for (let r = 0; r < p.rows; r++) path.push(next() < 0.5 ? 'L' : 'R');
  const bucket = path.filter((d) => d === 'R').length;
  return { path, bucket, multiplier: plinkoTable(p.rows, p.risk)[bucket] as number };
}

// ---------------------------------------------------------------- Keno
export const KENO_NUMBERS = 40;
export const KENO_DRAWN = 10;
export interface KenoParams { picks: number[]; risk: Risk }
export interface KenoResult { drawn: number[]; hits: number[]; multiplier: number }
const KENO_SHAPE: Record<Risk, { base: number; minHitsFrac: number }> = {
  low: { base: 2.2, minHitsFrac: 0.3 },
  medium: { base: 3.4, minHitsFrac: 0.45 },
  high: { base: 6, minHitsFrac: 0.6 },
};
const kenoCache = new Map<string, number[]>();

/** P(h hits | k picks), hypergeometric. */
export function kenoHitProb(k: number, h: number): number {
  return (binom(k, h) * binom(KENO_NUMBERS - k, KENO_DRAWN - h)) / binom(KENO_NUMBERS, KENO_DRAWN);
}
export function kenoTable(k: number, risk: Risk): number[] {
  const key = `${k}:${risk}`;
  const hit = kenoCache.get(key);
  if (hit) return hit;
  const { base, minHitsFrac } = KENO_SHAPE[risk];
  const minHits = Math.max(1, Math.ceil(k * minHitsFrac));
  const shape = Array.from({ length: k + 1 }, (_, h) => (h >= minHits ? base ** (h - minHits) : 0));
  const ev = shape.reduce((s, m, h) => s + m * kenoHitProb(k, h), 0);
  const table = shape.map((m) => Math.floor(((m * RTP) / ev) * 100) / 100);
  kenoCache.set(key, table);
  return table;
}
export function kenoRtp(k: number, risk: Risk): number {
  return kenoTable(k, risk).reduce((s, m, h) => s + m * kenoHitProb(k, h), 0);
}
export function playKeno(next: FloatStream, p: KenoParams): KenoResult {
  assert(Array.isArray(p.picks) && p.picks.length >= 1 && p.picks.length <= 10, 'pick 1–10 numbers');
  assert(new Set(p.picks).size === p.picks.length, 'picks must be unique');
  assert(p.picks.every((n) => Number.isInteger(n) && n >= 1 && n <= KENO_NUMBERS), `picks must be 1–${KENO_NUMBERS}`);
  assert(RISKS.includes(p.risk), 'risk must be low, medium or high');
  const drawn = pickDistinct(next, KENO_NUMBERS, KENO_DRAWN).map((i) => i + 1);
  const hits = p.picks.filter((n) => drawn.includes(n));
  return { drawn, hits, multiplier: kenoTable(p.picks.length, p.risk)[hits.length] as number };
}

// ---------------------------------------------------------------- Wheel
export const WHEEL_SEGMENTS = [10, 20, 30, 40, 50] as const;
export interface WheelParams { segments: number; risk: Risk }
export interface WheelResult { segment: number; multiplier: number }
const WHEEL_PATTERN: Record<Risk, number[]> = {
  low: [1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0],
  medium: [0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 3],
  high: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
};
const wheelCache = new Map<string, number[]>();
export function wheelTable(segments: number, risk: Risk): number[] {
  const key = `${segments}:${risk}`;
  const hit = wheelCache.get(key);
  if (hit) return hit;
  const pat = WHEEL_PATTERN[risk];
  const raw = Array.from({ length: segments }, (_, i) => pat[i % pat.length] as number);
  const mean = raw.reduce((a, b) => a + b, 0) / segments;
  const table = raw.map((m) => Math.floor(((m * RTP) / mean) * 100) / 100);
  wheelCache.set(key, table);
  return table;
}
export function playWheel(next: FloatStream, p: WheelParams): WheelResult {
  assert((WHEEL_SEGMENTS as readonly number[]).includes(p.segments), 'segments must be 10, 20, 30, 40 or 50');
  assert(RISKS.includes(p.risk), 'risk must be low, medium or high');
  const segment = Math.floor(next() * p.segments);
  return { segment, multiplier: wheelTable(p.segments, p.risk)[segment] as number };
}

// ---------------------------------------------------------------- Mines
export const MINES_TILES = 25;
export function validateMines(mines: number): void {
  assert(Number.isInteger(mines) && mines >= 1 && mines <= 24, 'mines must be 1–24');
}
/** Mine positions are fixed at bet time from the seed pair, so the whole board is verifiable. */
export function minePositions(next: FloatStream, mines: number): number[] {
  validateMines(mines);
  return pickDistinct(next, MINES_TILES, mines).sort((a, b) => a - b);
}
/** Cash-out multiplier after `safe` gems: RTP / P(surviving `safe` picks). */
export function minesMultiplier(mines: number, safe: number): number {
  if (safe === 0) return 1;
  return floorMult((RTP * binom(MINES_TILES, safe)) / binom(MINES_TILES - mines, safe));
}

// ---------------------------------------------------------------- Registry
export const ORIGINALS = [
  { id: 'dice', name: 'Dice', blurb: 'Roll over or under your target.' },
  { id: 'limbo', name: 'Limbo', blurb: 'Pick a multiplier, hope it clears.' },
  { id: 'plinko', name: 'Plinko', blurb: 'Drop the ball through the pegs.' },
  { id: 'mines', name: 'Mines', blurb: 'Find gems, dodge mines, cash out.' },
  { id: 'keno', name: 'Keno', blurb: 'Pick up to 10 of 40 numbers.' },
  { id: 'wheel', name: 'Wheel', blurb: 'Spin for a multiplier segment.' },
  { id: 'coinflip', name: 'Coinflip', blurb: 'Heads or tails, double up.' },
] as const;
export type OriginalId = (typeof ORIGINALS)[number]['id'];
