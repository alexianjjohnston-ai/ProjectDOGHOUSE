import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { tx } from '../db.js';
import { requireAdmin } from '../app.js';
import { badRequest, notFound } from '../lib/errors.js';
import { audit, lockWallet, post } from '../lib/ledger.js';

const routes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', async (req) => {
    requireAdmin(req);
  });

  app.get('/stats', async () => {
    const r = await app.db.query(
      `SELECT game, count(*)::bigint AS bets, COALESCE(sum(amount), 0)::bigint AS wagered, COALESCE(sum(payout), 0)::bigint AS paid,
              COALESCE(sum(amount - payout), 0)::bigint AS ggr
       FROM bets WHERE created_at > now() - interval '30 days' GROUP BY game ORDER BY wagered DESC LIMIT 200`,
    );
    const users = await app.db.query('SELECT count(*)::bigint AS n FROM users');
    return { last30Days: r.rows, users: users.rows[0].n };
  });

  app.get('/withdrawals', async (req) => {
    const q = z.object({ status: z.enum(['pending', 'approved', 'paid', 'rejected']).default('pending') }).parse(req.query);
    const r = await app.db.query(
      `SELECT w.*, u.username, u.kyc_status FROM withdrawals w JOIN users u ON u.id = w.user_id
       WHERE w.status = $1 ORDER BY w.id LIMIT 100`,
      [q.status],
    );
    return { withdrawals: r.rows };
  });

  app.post('/withdrawals/:id/approve', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.coerce.bigint() }).parse(req.params);
    const w = await tx(app.db, async (c) => {
      const r = await c.query("UPDATE withdrawals SET status = 'approved', decided_by = $2, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING *", [id, admin.id]);
      if (!r.rows[0]) throw notFound('No pending withdrawal with that id.');
      await audit(c, admin.id, 'withdrawal_approve', `withdrawal:${id}`, {}, req.ip);
      return r.rows[0];
    });
    // Funds were already held at request time; now hand off to the provider.
    const sent = await app.payments.sendPayout({ withdrawalId: w.id, userId: w.user_id, currency: w.currency, amount: w.amount, destination: w.destination });
    await app.db.query("UPDATE withdrawals SET status = 'paid', provider_ref = $2 WHERE id = $1", [id, sent.providerRef]);
    return { ok: true, status: 'paid' };
  });

  app.post('/withdrawals/:id/reject', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.coerce.bigint() }).parse(req.params);
    const { note } = z.object({ note: z.string().max(300).default('') }).parse(req.body ?? {});
    return tx(app.db, async (c) => {
      const peek = await c.query('SELECT user_id, currency FROM withdrawals WHERE id = $1', [id]);
      if (!peek.rows[0]) throw notFound();
      await lockWallet(c, peek.rows[0].user_id, peek.rows[0].currency);
      const r = await c.query(
        "UPDATE withdrawals SET status = 'rejected', note = $3, decided_by = $2, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING *",
        [id, admin.id, note],
      );
      const w = r.rows[0];
      if (!w) throw badRequest('Withdrawal is not pending.');
      await post(c, { userId: w.user_id, currency: w.currency, amount: w.amount, kind: 'withdrawal_refund', refType: 'withdrawal', refId: w.id });
      await audit(c, admin.id, 'withdrawal_reject', `withdrawal:${id}`, { note }, req.ip);
      return { ok: true, status: 'rejected' };
    });
  });

  app.get('/kyc', async () => {
    const r = await app.db.query("SELECT id, username, email, kyc_status, created_at FROM users WHERE kyc_status = 'pending' ORDER BY id LIMIT 100");
    return { users: r.rows };
  });

  app.post('/users/:id/kyc', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.coerce.bigint() }).parse(req.params);
    const { status } = z.object({ status: z.enum(['verified', 'rejected', 'none']) }).parse(req.body);
    await tx(app.db, async (c) => {
      const r = await c.query('UPDATE users SET kyc_status = $2 WHERE id = $1', [id, status]);
      if (!r.rowCount) throw notFound('User not found.');
      await audit(c, admin.id, 'kyc_set', `user:${id}`, { status }, req.ip);
    });
    return { ok: true };
  });

  app.get('/users', async (req) => {
    const q = z.object({ q: z.string().max(40).default('') }).parse(req.query);
    const r = await app.db.query(
      `SELECT u.id, u.username, u.email, u.role, u.kyc_status, u.self_excluded_until, u.created_at, w.balance
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id AND w.currency = 'USD'
       WHERE $1 = '' OR u.username ILIKE '%' || $1 || '%' ORDER BY u.id DESC LIMIT 50`,
      [q.q],
    );
    return { users: r.rows };
  });

  app.get('/audit', async () => {
    const r = await app.db.query('SELECT a.*, u.username AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100');
    return { entries: r.rows };
  });
};

export default routes;
