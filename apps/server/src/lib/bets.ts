import { createFloatStream, payoutFor, type FloatStream } from '@dh/shared';
import type { Config } from '../config.js';
import { tx, type Db } from '../db.js';
import { badRequest } from './errors.js';
import { lockWallet, post } from './ledger.js';
import { assertCanBet } from './rg.js';
import { takeNonce } from './seeds.js';

export interface PlayOutcome<R> {
  multiplier: number;
  /** Returned to the client. */
  result: R;
  /** Stored with the bet (keep small; large outcomes are re-derivable from the seeds). */
  stored: object;
}

export function checkStake(cfg: Config, amount: bigint): void {
  if (amount < cfg.MIN_BET) throw badRequest(`Minimum bet is ${cfg.MIN_BET} cents.`, 'bet_too_small');
  if (amount > cfg.MAX_BET) throw badRequest(`Maximum bet is ${cfg.MAX_BET} cents.`, 'bet_too_large');
}

/**
 * Settle a single-step bet atomically: lock wallet, check limits, take a nonce,
 * compute the provably fair outcome, debit the stake, credit the payout, record the bet.
 */
export async function placeBet<R>(
  db: Db,
  cfg: Config,
  input: { userId: bigint; game: string; currency: string; amount: bigint; params: object },
  play: (next: FloatStream) => PlayOutcome<R>,
) {
  checkStake(cfg, input.amount);
  return tx(db, async (c) => {
    const balance = await lockWallet(c, input.userId, input.currency);
    if (balance < input.amount) throw badRequest('Insufficient balance.', 'insufficient_balance');
    await assertCanBet(c, input.userId, input.currency, input.amount);
    const seed = await takeNonce(c, input.userId);
    const out = play(createFloatStream(seed.server_seed, seed.client_seed, Number(seed.nonce)));
    let payout = payoutFor(input.amount, out.multiplier);
    if (payout > cfg.MAX_PAYOUT) payout = cfg.MAX_PAYOUT;

    const bet = await c.query<{ id: bigint; created_at: Date }>(
      `INSERT INTO bets (user_id, game, currency, amount, payout, multiplier, seed_id, nonce, params, result)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, created_at`,
      [input.userId, input.game, input.currency, input.amount, payout, out.multiplier, seed.id, seed.nonce, JSON.stringify(input.params), JSON.stringify(out.stored)],
    );
    const betId = bet.rows[0]!.id;
    let newBalance = await post(c, { userId: input.userId, currency: input.currency, amount: -input.amount, kind: 'bet', refType: 'bet', refId: betId });
    if (payout > 0n)
      newBalance = await post(c, { userId: input.userId, currency: input.currency, amount: payout, kind: 'win', refType: 'bet', refId: betId });

    return {
      bet: {
        id: betId,
        game: input.game,
        amount: input.amount,
        payout,
        multiplier: out.multiplier,
        nonce: seed.nonce,
        serverSeedHash: seed.server_seed_hash,
        clientSeed: seed.client_seed,
        createdAt: bet.rows[0]!.created_at,
      },
      result: out.result,
      balance: newBalance,
    };
  });
}
