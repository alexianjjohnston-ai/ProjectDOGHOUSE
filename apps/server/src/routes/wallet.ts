import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { parseMoney } from '@dh/shared';
import { tx } from '../db.js';
import { requireUser } from '../app.js';
import { badRequest, forbidden } from '../lib/errors.js';
import { audit, lockWallet, post } from '../lib/ledger.js';
import { assertCanDeposit, getLimits } from '../lib/rg.js';

export const Money = z.string().transform((s, ctx) => {
  const v = parseMoney(s);
  if (v === null || v <= 0n) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'amount must be a positive number with at most 2 decimals' });
    return z.NEVER;
  }
  return v;
});
export const Currency = z.literal('USD').default('USD');

const routes: FastifyPluginAsync = async (app) => {
  app.get('/wallet', async (req) => {
    const u = requireUser(req);
    const r = await app.db.query<{ currency: string; balance: bigint }>('SELECT currency, balance FROM wallets WHERE user_id = $1 ORDER BY currency', [u.id]);
    return { balances: r.rows, payments: { provider: app.payments.name, enabled: app.payments.enabled } };
  });

  app.get('/wallet/ledger', async (req) => {
    const u = requireUser(req);
    const q = z.object({ before: z.coerce.bigint().optional() }).parse(req.query);
    const r = await app.db.query(
      `SELECT id, currency, amount, balance_after, kind, ref_type, ref_id, created_at FROM ledger
       WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT 50`,
      [u.id, q.before ?? null],
    );
    return { entries: r.rows };
  });

  app.post('/wallet/deposit', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const u = requireUser(req);
    if (!app.payments.enabled) throw forbidden('Deposits are not available right now.', 'payments_disabled');
    const body = z.object({ amount: Money, currency: Currency }).parse(req.body);
    if (body.amount > 1_000_000_00n) throw badRequest('Maximum single deposit is $1,000,000.', 'deposit_too_large');

    const dep = await tx(app.db, async (c) => {
      await lockWallet(c, u.id, body.currency);
      await assertCanDeposit(c, u.id, body.currency, body.amount);
      const r = await c.query<{ id: bigint }>(
        'INSERT INTO deposits (user_id, currency, amount, provider) VALUES ($1, $2, $3, $4) RETURNING id',
        [u.id, body.currency, body.amount, app.payments.name],
      );
      return r.rows[0]!;
    });
    const init = await app.payments.createDeposit({ depositId: dep.id, userId: u.id, currency: body.currency, amount: body.amount });
    if (init.status !== 'completed') {
      await app.db.query('UPDATE deposits SET provider_ref = $2 WHERE id = $1', [dep.id, init.providerRef]);
      return { depositId: dep.id, status: 'pending', redirectUrl: init.redirectUrl };
    }
    // A real provider confirms via a signed webhook that calls the same completion step.
    const balance = await tx(app.db, async (c) => {
      await lockWallet(c, u.id, body.currency);
      const upd = await c.query(
        "UPDATE deposits SET status = 'completed', provider_ref = $2, completed_at = now() WHERE id = $1 AND status = 'pending'",
        [dep.id, init.providerRef],
      );
      if (!upd.rowCount) throw badRequest('Deposit already processed.');
      return post(c, { userId: u.id, currency: body.currency, amount: body.amount, kind: 'deposit', refType: 'deposit', refId: dep.id });
    });
    return { depositId: dep.id, status: 'completed', balance };
  });

  app.post('/wallet/withdraw', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const u = requireUser(req);
    if (!app.payments.enabled) throw forbidden('Withdrawals are not available right now.', 'payments_disabled');
    const body = z.object({ amount: Money, currency: Currency, destination: z.string().trim().min(4).max(200) }).parse(req.body);
    if (u.kycStatus !== 'verified') throw forbidden('Verify your identity before withdrawing.', 'kyc_required');
    if (body.amount < app.config.MIN_WITHDRAWAL) throw badRequest(`Minimum withdrawal is ${app.config.MIN_WITHDRAWAL} cents.`);
    return tx(app.db, async (c) => {
      const bal = await lockWallet(c, u.id, body.currency);
      if (bal < body.amount) throw badRequest('Insufficient balance.', 'insufficient_balance');
      const w = await c.query<{ id: bigint }>(
        'INSERT INTO withdrawals (user_id, currency, amount, destination, provider) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [u.id, body.currency, body.amount, body.destination, app.payments.name],
      );
      const id = w.rows[0]!.id;
      const balance = await post(c, { userId: u.id, currency: body.currency, amount: -body.amount, kind: 'withdrawal_hold', refType: 'withdrawal', refId: id });
      await audit(c, u.id, 'withdraw_request', `withdrawal:${id}`, { amount: body.amount.toString() }, req.ip);
      return { withdrawalId: id, status: 'pending', balance };
    });
  });

  app.get('/wallet/withdrawals', async (req) => {
    const u = requireUser(req);
    const r = await app.db.query(
      'SELECT id, currency, amount, destination, status, note, created_at, decided_at FROM withdrawals WHERE user_id = $1 ORDER BY id DESC LIMIT 50',
      [u.id],
    );
    return { withdrawals: r.rows };
  });

  // ---------------------------------------------------------------- Responsible gaming
  app.get('/account/limits', async (req) => {
    const u = requireUser(req);
    const limits = await tx(app.db, (c) => getLimits(c, u.id));
    const ex = await app.db.query<{ until: Date | null }>('SELECT self_excluded_until AS until FROM users WHERE id = $1', [u.id]);
    return { limits, selfExcludedUntil: ex.rows[0]?.until ?? null };
  });

  app.put('/account/limits', async (req) => {
    const u = requireUser(req);
    const Lim = z.union([Money, z.null()]);
    const body = z.object({ dailyDeposit: Lim, dailyLoss: Lim }).parse(req.body);
    return tx(app.db, async (c) => {
      await c.query('INSERT INTO rg_limits (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [u.id]);
      const cur = await getLimits(c, u.id);
      await c.query('SELECT 1 FROM rg_limits WHERE user_id = $1 FOR UPDATE', [u.id]);
      // Tighter limits apply now; looser ones (higher or removed) wait 24 hours.
      const apply = (current: bigint | null, next: bigint | null) => {
        if (next === current) return { now: current, pending: null, clear: false };
        if (next !== null && (current === null || next < current)) return { now: next, pending: null, clear: false };
        return { now: current, pending: next, clear: next === null };
      };
      const d = apply(cur.daily_deposit, body.dailyDeposit);
      const l = apply(cur.daily_loss, body.dailyLoss);
      const hasPending = d.pending !== null || d.clear || l.pending !== null || l.clear;
      await c.query(
        `UPDATE rg_limits SET daily_deposit = $2, daily_loss = $3, pending_daily_deposit = $4, pending_daily_loss = $5,
           pending_clear_deposit = $6, pending_clear_loss = $7, pending_effective_at = $8 WHERE user_id = $1`,
        [u.id, d.now, l.now, d.pending, l.pending, d.clear, l.clear, hasPending ? new Date(Date.now() + 24 * 3600_000) : null],
      );
      await audit(c, u.id, 'limits_update', null, { dailyDeposit: body.dailyDeposit?.toString() ?? null, dailyLoss: body.dailyLoss?.toString() ?? null }, req.ip);
      return { limits: await getLimits(c, u.id) };
    });
  });

  app.post('/account/self-exclude', async (req) => {
    const u = requireUser(req);
    const body = z.object({ days: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(180), z.literal(365), z.literal(3650)]) }).parse(req.body);
    const until = new Date(Date.now() + body.days * 24 * 3600_000);
    await tx(app.db, async (c) => {
      // Never shortens an existing exclusion.
      await c.query('UPDATE users SET self_excluded_until = GREATEST(COALESCE(self_excluded_until, now()), $2) WHERE id = $1', [u.id, until]);
      await audit(c, u.id, 'self_exclude', null, { days: body.days }, req.ip);
    });
    return { selfExcludedUntil: until };
  });

  app.post('/account/kyc', async (req) => {
    const u = requireUser(req);
    // Placeholder for a KYC vendor hand-off: marks the account as awaiting review.
    await app.db.query("UPDATE users SET kyc_status = 'pending' WHERE id = $1 AND kyc_status IN ('none', 'rejected')", [u.id]);
    return { kycStatus: 'pending' };
  });
};

export default routes;
