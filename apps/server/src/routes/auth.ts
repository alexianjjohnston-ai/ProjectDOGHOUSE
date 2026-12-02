import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { tx } from '../db.js';
import { SESSION_COOKIE, requireUser } from '../app.js';
import { badRequest, conflict, HttpError } from '../lib/errors.js';
import { audit } from '../lib/ledger.js';
import { dummyHash, hashPassword, randomToken, sha256, verifyPassword } from '../lib/security.js';

const Username = z.string().regex(/^[A-Za-z0-9_]{3,20}$/, 'username must be 3–20 letters, numbers or _');
const Password = z.string().min(10, 'password must be at least 10 characters').max(200);

const MAX_FAILED = 8;
const LOCK_MINUTES = 15;

const routes: FastifyPluginAsync = async (app) => {
  const authLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  async function startSession(userId: bigint, req: { ip: string; headers: Record<string, unknown> }, reply: import('fastify').FastifyReply) {
    const token = randomToken();
    const csrf = randomToken(24);
    const ttlMs = app.config.SESSION_TTL_HOURS * 3600_000;
    await app.db.query(
      'INSERT INTO sessions (token_hash, user_id, csrf_token, ip, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [sha256(token), userId, csrf, req.ip, String(req.headers['user-agent'] ?? '').slice(0, 300), new Date(Date.now() + ttlMs)],
    );
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: app.config.COOKIE_SECURE,
      sameSite: 'strict',
      path: '/',
      maxAge: ttlMs / 1000,
    });
    return csrf;
  }

  app.post('/register', authLimit, async (req, reply) => {
    const body = z
      .object({
        username: Username,
        password: Password,
        email: z.string().email().max(200).optional(),
        over18: z.literal(true, { errorMap: () => ({ message: 'you must confirm you are of legal gambling age' }) }),
        acceptTerms: z.literal(true, { errorMap: () => ({ message: 'you must accept the terms' }) }),
      })
      .parse(req.body);
    const hash = await hashPassword(body.password);
    const user = await tx(app.db, async (c) => {
      const r = await c.query<{ id: bigint }>(
        'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id',
        [body.username, body.email ?? null, hash],
      );
      if (!r.rows[0]) throw conflict('That username or email is already taken.', 'taken');
      await c.query("INSERT INTO wallets (user_id, currency) VALUES ($1, 'USD')", [r.rows[0].id]);
      await audit(c, r.rows[0].id, 'register', null, {}, req.ip);
      return r.rows[0];
    });
    const csrfToken = await startSession(user.id, req, reply);
    return { user: { id: user.id, username: body.username, role: 'player', kycStatus: 'none' }, csrfToken };
  });

  app.post('/login', authLimit, async (req, reply) => {
    const body = z.object({ username: z.string().max(40), password: z.string().max(200) }).parse(req.body);
    const r = await app.db.query<{ id: bigint; username: string; role: string; kyc_status: string; password_hash: string; locked_until: Date | null }>(
      'SELECT id, username, role, kyc_status, password_hash, locked_until FROM users WHERE lower(username) = lower($1)',
      [body.username],
    );
    const u = r.rows[0];
    const ok = await verifyPassword(body.password, u?.password_hash ?? (await dummyHash()));
    if (u?.locked_until && u.locked_until > new Date())
      throw new HttpError(429, 'Too many failed attempts. Try again later.', 'locked');
    if (!u || !ok) {
      if (u)
        await app.db.query(
          `UPDATE users SET failed_logins = failed_logins + 1,
             locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
           WHERE id = $1`,
          [u.id, MAX_FAILED, LOCK_MINUTES],
        );
      throw badRequest('Invalid username or password.', 'bad_credentials');
    }
    await app.db.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [u.id]);
    const csrfToken = await startSession(u.id, req, reply);
    return { user: { id: u.id, username: u.username, role: u.role, kycStatus: u.kyc_status }, csrfToken };
  });

  app.post('/logout', async (req, reply) => {
    const sid = req.cookies[SESSION_COOKIE];
    if (sid) await app.db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(sid)]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.post('/logout-all', async (req, reply) => {
    const u = requireUser(req);
    await app.db.query('DELETE FROM sessions WHERE user_id = $1', [u.id]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.post('/password', authLimit, async (req) => {
    const u = requireUser(req);
    const body = z.object({ current: z.string().max(200), next: Password }).parse(req.body);
    const r = await app.db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [u.id]);
    if (!(await verifyPassword(body.current, r.rows[0]!.password_hash))) throw badRequest('Current password is wrong.', 'bad_credentials');
    await app.db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, await hashPassword(body.next)]);
    // Sign out every other session.
    await app.db.query('DELETE FROM sessions WHERE user_id = $1 AND csrf_token <> $2', [u.id, u.csrfToken]);
    return { ok: true };
  });

  app.get('/me', async (req) => {
    if (!req.user) return { user: null, csrfToken: null };
    const { csrfToken, ...user } = req.user;
    return { user, csrfToken };
  });
};

export default routes;
