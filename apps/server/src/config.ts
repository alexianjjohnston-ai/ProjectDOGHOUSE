import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(25565),
  /**
   * Exact origin(s) browsers use, comma-separated (e.g. local address + tunnel address).
   * State-changing requests from any other Origin are rejected.
   */
  PUBLIC_ORIGIN: z
    .string()
    .default('http://localhost:25565')
    .transform((v) => v.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean))
    .pipe(z.array(z.string().url()).min(1)),
  DATABASE_URL: z.string().min(1),
  COOKIE_SECURE: bool.default('false'),
  TRUST_PROXY: bool.default('false'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(24 * 7),
  PAYMENTS_PROVIDER: z.enum(['sandbox', 'disabled']).default('sandbox'),
  ALLOW_SANDBOX_IN_PRODUCTION: bool.default('false'),
  MIN_BET: z.coerce.bigint().default(10n),
  MAX_BET: z.coerce.bigint().default(100_000n),
  MAX_PAYOUT: z.coerce.bigint().default(100_000_000n),
  MIN_WITHDRAWAL: z.coerce.bigint().default(1_000n),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Invalid configuration:\n  ${msg}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && c.PAYMENTS_PROVIDER === 'sandbox' && !c.ALLOW_SANDBOX_IN_PRODUCTION)
    throw new Error('PAYMENTS_PROVIDER=sandbox credits deposits for free; refusing to run it in production. Set PAYMENTS_PROVIDER=disabled (or a real provider).');
  const publicHttp = c.PUBLIC_ORIGIN.filter((o) => o.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  if (publicHttp.length)
    console.warn(`WARNING: ${publicHttp.join(', ')} is plain HTTP on a public address. Passwords and session cookies cross the internet unencrypted; use an HTTPS tunnel or proxy and COOKIE_SECURE=true for anything beyond testing.`);
  return c;
}
