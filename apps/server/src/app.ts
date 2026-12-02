import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { GameParamError } from '@dh/shared';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { HttpError, forbidden, unauthorized } from './lib/errors.js';
import { sha256 } from './lib/security.js';
import { paymentProvider, type PaymentProvider } from './lib/payments.js';
import authRoutes from './routes/auth.js';
import walletRoutes from './routes/wallet.js';
import playRoutes from './routes/play.js';
import adminRoutes from './routes/admin.js';

export interface SessionUser {
  id: bigint;
  username: string;
  role: 'player' | 'admin';
  kycStatus: string;
  csrfToken: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
    payments: PaymentProvider;
  }
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export const SESSION_COOKIE = 'dh_sid';

export function requireUser(req: FastifyRequest): SessionUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export function requireAdmin(req: FastifyRequest): SessionUser {
  const u = requireUser(req);
  if (u.role !== 'admin') throw forbidden();
  return u;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameOrigin(origin: string, host: string | undefined): boolean {
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function buildApp(config: Config, db: Db) {
  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 16 * 1024,
    logger: config.NODE_ENV === 'test' ? false : {
      level: config.LOG_LEVEL,
      redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]'],
    },
  });

  app.decorate('db', db);
  app.decorate('config', config);
  app.decorate('payments', paymentProvider(config.PAYMENTS_PROVIDER));
  app.decorateRequest('user', null);

  // BigInt-safe JSON: money goes out as strings.
  app.setReplySerializer((payload) => JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.COOKIE_SECURE ? [] : null,
      },
    },
    hsts: config.COOKIE_SECURE ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
  });

  // Session lookup + CSRF/Origin checks for every state-changing API call.
  app.addHook('onRequest', async (req) => {
    const sid = req.cookies[SESSION_COOKIE];
    if (sid && sid.length < 200) {
      const r = await db.query<{ id: bigint; username: string; role: 'player' | 'admin'; kyc_status: string; csrf_token: string }>(
        `SELECT u.id, u.username, u.role, u.kyc_status, s.csrf_token FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [sha256(sid)],
      );
      const row = r.rows[0];
      if (row) req.user = { id: row.id, username: row.username, role: row.role, kycStatus: row.kyc_status, csrfToken: row.csrf_token };
    }
    if (!SAFE_METHODS.has(req.method) && req.url.startsWith('/api/')) {
      const origin = req.headers.origin;
      // Allowed: a configured origin, or same-origin (Origin host equals the Host the request was
      // sent to, e.g. a tunnel URL). A cross-site page can't make the browser send a matching pair.
      if (origin && !config.PUBLIC_ORIGIN.includes(origin) && !sameOrigin(origin, req.headers.host))
        throw forbidden('Cross-origin request blocked.', 'bad_origin');
      if (req.user) {
        const header = req.headers['x-csrf-token'];
        if (typeof header !== 'string' || !safeEqual(header, req.user.csrfToken)) throw forbidden('Invalid CSRF token.', 'bad_csrf');
      }
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof ZodError)
      return reply.status(400).send({ error: 'validation', message: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
    if (err instanceof GameParamError) return reply.status(400).send({ error: 'bad_params', message: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.status(status).send({ error: 'request', message: (err as Error).message });
    req.log.error(err);
    return reply.status(500).send({ error: 'internal', message: 'Something went wrong.' });
  });

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(walletRoutes, { prefix: '/api' });
  await app.register(playRoutes, { prefix: '/api' });
  await app.register(adminRoutes, { prefix: '/api/admin' });
  app.get('/api/health', async () => ({ ok: true }));

  // Serve the built web app (single origin, no CORS needed).
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.method !== 'GET') return reply.status(404).send({ error: 'not_found', message: 'Not found.' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
