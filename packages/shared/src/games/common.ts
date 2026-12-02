export const HOUSE_EDGE = 0.01;
export const RTP = 1 - HOUSE_EDGE;

export class GameParamError extends Error {}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new GameParamError(msg);
}

/** Round a multiplier down to 4 decimals so payouts never exceed the advertised odds. */
export function floorMult(m: number): number {
  return Math.floor(m * 10000 + 1e-9) / 10000;
}

export function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export type Risk = 'low' | 'medium' | 'high';
export const RISKS: readonly Risk[] = ['low', 'medium', 'high'];
