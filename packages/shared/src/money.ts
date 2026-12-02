/** All amounts are integer minor units (cents) held as bigint on the server, strings on the wire. */
export const CURRENCIES = ['USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** payout = floor(amount * multiplier), using 4-decimal fixed point to avoid float drift. */
export function payoutFor(amount: bigint, multiplier: number): bigint {
  const m = BigInt(Math.floor(multiplier * 10000 + 1e-9));
  return (amount * m) / 10000n;
}

export function formatMoney(minor: bigint | string | number, currency: Currency = 'USD'): string {
  const v = BigInt(minor);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${currency === 'USD' ? '$' : ''}${whole}.${cents}`;
}

export function parseMoney(input: string): bigint | null {
  const m = /^\s*(\d{1,12})(?:\.(\d{1,2}))?\s*$/.exec(input);
  if (!m) return null;
  return BigInt(m[1]!) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
}
