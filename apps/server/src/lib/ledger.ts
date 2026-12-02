/**
 * Wallet + ledger. Every balance change goes through `post`, inside a transaction that
 * already holds the wallet row lock (`lockWallet`). Lock order everywhere: wallet, then seed.
 */
import type { Tx } from '../db.js';
import { badRequest } from './errors.js';

export type LedgerKind = 'bet' | 'win' | 'deposit' | 'withdrawal_hold' | 'withdrawal_refund' | 'adjustment';

export async function lockWallet(c: Tx, userId: bigint, currency: string): Promise<bigint> {
  await c.query('INSERT INTO wallets (user_id, currency) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, currency]);
  const r = await c.query<{ balance: bigint }>('SELECT balance FROM wallets WHERE user_id = $1 AND currency = $2 FOR UPDATE', [userId, currency]);
  return r.rows[0]!.balance;
}

/** Apply a signed amount to a locked wallet and append the matching ledger row. */
export async function post(
  c: Tx,
  e: { userId: bigint; currency: string; amount: bigint; kind: LedgerKind; refType?: string; refId?: bigint },
): Promise<bigint> {
  const r = await c.query<{ balance: bigint }>(
    'UPDATE wallets SET balance = balance + $3 WHERE user_id = $1 AND currency = $2 RETURNING balance',
    [e.userId, e.currency, e.amount],
  );
  const balance = r.rows[0]?.balance;
  if (balance === undefined) throw new Error('wallet not locked');
  if (balance < 0n) throw badRequest('Insufficient balance.', 'insufficient_balance');
  await c.query(
    'INSERT INTO ledger (user_id, currency, amount, balance_after, kind, ref_type, ref_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [e.userId, e.currency, e.amount, balance, e.kind, e.refType ?? null, e.refId ?? null],
  );
  return balance;
}

export async function audit(c: Tx, actorId: bigint | null, action: string, target: string | null, details: object, ip?: string) {
  await c.query('INSERT INTO audit_log (actor_id, action, target, details, ip) VALUES ($1, $2, $3, $4, $5)', [actorId, action, target, JSON.stringify(details), ip ?? null]);
}
