/** Responsible gaming: self-exclusion, daily deposit and loss limits. */
import type { Tx } from '../db.js';
import { forbidden } from './errors.js';

export interface Limits {
  daily_deposit: bigint | null;
  daily_loss: bigint | null;
  pending_daily_deposit: bigint | null;
  pending_daily_loss: bigint | null;
  pending_clear_deposit: boolean;
  pending_clear_loss: boolean;
  pending_effective_at: Date | null;
}

/** Load limits, first applying any raised/removed limit whose 24h cooling-off has passed. */
export async function getLimits(c: Tx, userId: bigint): Promise<Limits> {
  await c.query(
    `UPDATE rg_limits SET
       daily_deposit = CASE WHEN pending_clear_deposit THEN NULL ELSE COALESCE(pending_daily_deposit, daily_deposit) END,
       daily_loss    = CASE WHEN pending_clear_loss THEN NULL ELSE COALESCE(pending_daily_loss, daily_loss) END,
       pending_daily_deposit = NULL, pending_daily_loss = NULL,
       pending_clear_deposit = false, pending_clear_loss = false, pending_effective_at = NULL
     WHERE user_id = $1 AND pending_effective_at IS NOT NULL AND pending_effective_at <= now()`,
    [userId],
  );
  const r = await c.query<Limits>('SELECT * FROM rg_limits WHERE user_id = $1', [userId]);
  return (
    r.rows[0] ?? {
      daily_deposit: null, daily_loss: null, pending_daily_deposit: null, pending_daily_loss: null,
      pending_clear_deposit: false, pending_clear_loss: false, pending_effective_at: null,
    }
  );
}

export async function assertNotExcluded(c: Tx, userId: bigint): Promise<void> {
  const r = await c.query<{ until: Date | null }>('SELECT self_excluded_until AS until FROM users WHERE id = $1', [userId]);
  const until = r.rows[0]?.until;
  if (until && until > new Date())
    throw forbidden(`Your account is self-excluded until ${until.toISOString().slice(0, 10)}.`, 'self_excluded');
}

export async function assertCanBet(c: Tx, userId: bigint, currency: string, amount: bigint): Promise<void> {
  await assertNotExcluded(c, userId);
  const { daily_loss } = await getLimits(c, userId);
  if (daily_loss === null) return;
  const r = await c.query<{ net: bigint }>(
    `SELECT COALESCE(SUM(amount - payout), 0)::bigint AS net FROM bets
     WHERE user_id = $1 AND currency = $2 AND created_at > now() - interval '24 hours'`,
    [userId, currency],
  );
  const net = r.rows[0]!.net;
  if (net + amount > daily_loss) throw forbidden('This bet would exceed your daily loss limit.', 'loss_limit');
}

export async function assertCanDeposit(c: Tx, userId: bigint, currency: string, amount: bigint): Promise<void> {
  await assertNotExcluded(c, userId);
  const { daily_deposit } = await getLimits(c, userId);
  if (daily_deposit === null) return;
  const r = await c.query<{ total: bigint }>(
    `SELECT COALESCE(SUM(amount), 0)::bigint AS total FROM deposits
     WHERE user_id = $1 AND currency = $2 AND status <> 'failed' AND created_at > now() - interval '24 hours'`,
    [userId, currency],
  );
  if (r.rows[0]!.total + amount > daily_deposit) throw forbidden('This deposit would exceed your daily deposit limit.', 'deposit_limit');
}
