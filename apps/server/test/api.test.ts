/**
 * End-to-end API tests against a real PostgreSQL database (TEST_DATABASE_URL).
 * The test database's public schema is wiped at the start of the run.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFloatStream, getSlot, hashServerSeed, payScaleFor, playDice, spinSlot } from '@dh/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is not set');
const ORIGIN = 'http://localhost:3000';
let db: Db;
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  db = createPool(url);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(db, () => {});
  const config = loadConfig({ ...process.env, NODE_ENV: 'test', DATABASE_URL: url, PUBLIC_ORIGIN: ORIGIN, PAYMENTS_PROVIDER: 'sandbox' });
  app = await buildApp(config, db);
});
after(async () => {
  await app.close();
  await db.end();
});

let ipCounter = 0;
interface Client { cookie: string; csrf: string; username: string; id: string; ip: string }

async function register(username: string): Promise<Client> {
  // Each test user gets its own address so the per-IP auth rate limit does not interfere.
  const res = await app.inject({
    method: 'POST', url: '/api/auth/register', headers: { origin: ORIGIN }, remoteAddress: `10.0.0.${++ipCounter}`,
    payload: { username, password: 'correct horse battery', over18: true, acceptTerms: true },
  });
  assert.equal(res.statusCode, 200, res.body);
  const setCookie = String(res.headers['set-cookie']);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const body = res.json();
  return { cookie: setCookie.split(';')[0]!, csrf: body.csrfToken, username, id: body.user.id, ip: `10.0.0.${ipCounter}` };
}

function call(c: Client | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { origin: ORIGIN, ...extra };
  if (c) {
    headers.cookie = c.cookie;
    headers['x-csrf-token'] = c.csrf;
  }
  return app.inject({ method, url, headers, payload, remoteAddress: c?.ip ?? '127.0.0.1' });
}

async function balance(c: Client): Promise<bigint> {
  const res = await call(c, 'GET', '/api/wallet');
  return BigInt(res.json().balances[0].balance);
}

async function ledgerMatches(c: Client) {
  const r = await db.query('SELECT COALESCE(sum(amount),0)::bigint AS s FROM ledger WHERE user_id = $1', [c.id]);
  assert.equal(r.rows[0].s, await balance(c), 'ledger sum must equal wallet balance');
}

test('auth: register, me, duplicate username, wrong password', async () => {
  const a = await register('alice_1');
  const me = (await call(a, 'GET', '/api/auth/me')).json();
  assert.equal(me.user.username, 'alice_1');
  assert.equal(me.user.password_hash, undefined);
  const dup = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { origin: ORIGIN }, payload: { username: 'ALICE_1', password: 'another long pass', over18: true, acceptTerms: true } });
  assert.equal(dup.statusCode, 409);
  const bad = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: { username: 'alice_1', password: 'wrong password!' } });
  assert.equal(bad.statusCode, 400);
  const good = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: { username: 'alice_1', password: 'correct horse battery' } });
  assert.equal(good.statusCode, 200);
  const under = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { origin: ORIGIN }, payload: { username: 'kid_1', password: 'correct horse battery', over18: false, acceptTerms: true } });
  assert.equal(under.statusCode, 400);
});

test('security: CSRF token and Origin are enforced; anonymous cannot bet', async () => {
  const c = await register('csrf_user');
  const noCsrf = await app.inject({ method: 'POST', url: '/api/wallet/deposit', headers: { origin: ORIGIN, cookie: c.cookie }, payload: { amount: '10' } });
  assert.equal(noCsrf.statusCode, 403);
  const evil = await call(c, 'POST', '/api/wallet/deposit', { amount: '10' }, { origin: 'https://evil.example' });
  assert.equal(evil.statusCode, 403);
  // Same-origin requests through a tunnel hostname are allowed; mismatched host is not.
  const tunnel = await call(c, 'POST', '/api/wallet/deposit', { amount: '10' }, { origin: 'https://abc.trycloudflare.com', host: 'abc.trycloudflare.com' });
  assert.equal(tunnel.statusCode, 200, tunnel.body);
  const spoof = await call(c, 'POST', '/api/wallet/deposit', { amount: '10' }, { origin: 'https://evil.example', host: 'abc.trycloudflare.com' });
  assert.equal(spoof.statusCode, 403);
  const anon = await call(null, 'POST', '/api/games/dice/bet', { amount: '1', params: { target: 50, direction: 'under' } });
  assert.equal(anon.statusCode, 401);
  const res = await app.inject({ method: 'GET', url: '/api/health' });
  assert.ok(res.headers['content-security-policy']);
  assert.equal(res.headers['x-frame-options'], 'SAMEORIGIN');
});

test('dice bet settles correctly and verifies after seed rotation', async () => {
  const c = await register('dice_user');
  assert.equal((await call(c, 'POST', '/api/wallet/deposit', { amount: '100' })).statusCode, 200);
  assert.equal(await balance(c), 10000n);
  const fair = (await call(c, 'GET', '/api/fair')).json();
  const res = await call(c, 'POST', '/api/games/dice/bet', { amount: '10', params: { target: 50, direction: 'under' } });
  assert.equal(res.statusCode, 200, res.body);
  const { bet, result } = res.json();
  assert.equal(bet.serverSeedHash, fair.active.serverSeedHash);
  assert.equal(BigInt(res.json().balance), 10000n - 1000n + BigInt(bet.payout));
  const rot = (await call(c, 'POST', '/api/fair/rotate', { clientSeed: 'my-own-seed' })).json();
  assert.equal(hashServerSeed(rot.revealed.serverSeed), bet.serverSeedHash);
  const replay = playDice(createFloatStream(rot.revealed.serverSeed, bet.clientSeed, Number(bet.nonce)), { target: 50, direction: 'under' });
  assert.equal(replay.roll, result.roll);
  assert.equal(rot.active.clientSeed, 'my-own-seed');
  await ledgerMatches(c);
});

test('slot spin is reproducible from the revealed seed', async () => {
  const c = await register('slot_user');
  await call(c, 'POST', '/api/wallet/deposit', { amount: '50' });
  const slug = 'candy-cascade';
  const spins = [];
  for (let i = 0; i < 5; i++) {
    const r = await call(c, 'POST', `/api/slots/${slug}/spin`, { amount: '1' });
    assert.equal(r.statusCode, 200, r.body);
    spins.push(r.json());
  }
  const rot = (await call(c, 'POST', '/api/fair/rotate', {})).json();
  for (const s of spins) {
    const replay = spinSlot(getSlot(slug)!, createFloatStream(rot.revealed.serverSeed, s.bet.clientSeed, Number(s.bet.nonce)), payScaleFor(slug));
    assert.deepEqual(replay, s.result);
  }
  await ledgerMatches(c);
  assert.equal((await call(c, 'POST', '/api/slots/not-a-slot/spin', { amount: '1' })).statusCode, 404);
});

test('mines: reveal, cash out, no seed rotation mid-round', async () => {
  const c = await register('mines_user');
  await call(c, 'POST', '/api/wallet/deposit', { amount: '20' });
  const start = await call(c, 'POST', '/api/games/mines/start', { amount: '5', mines: 1 });
  assert.equal(start.statusCode, 200, start.body);
  assert.equal(start.json().round.mine_positions, undefined, 'mine positions must stay secret');
  assert.equal((await call(c, 'POST', '/api/fair/rotate', {})).statusCode, 409);
  assert.equal((await call(c, 'POST', '/api/games/mines/start', { amount: '1', mines: 1 })).statusCode, 409);
  // With 1 mine a reveal is safe 24/25 of the time; retry a new round if we hit it.
  let r = await call(c, 'POST', '/api/games/mines/reveal', { tile: 0 });
  for (let i = 0; i < 3 && r.json().hit; i++) {
    assert.equal(r.json().round.status, 'lost');
    await call(c, 'POST', '/api/games/mines/start', { amount: '5', mines: 1 });
    r = await call(c, 'POST', '/api/games/mines/reveal', { tile: 0 });
  }
  assert.equal(r.json().hit, false);
  assert.equal((await call(c, 'POST', '/api/games/mines/reveal', { tile: 0 })).statusCode, 400);
  const out = await call(c, 'POST', '/api/games/mines/cashout');
  assert.equal(out.statusCode, 200, out.body);
  assert.equal(out.json().payout, String((500n * BigInt(Math.floor(0.99 * 25 / 24 * 10000))) / 10000n));
  assert.equal(out.json().round.mines.length, 1);
  assert.equal((await call(c, 'POST', '/api/games/mines/cashout')).statusCode, 404);
  await ledgerMatches(c);
});

test('stake limits and insufficient balance are rejected', async () => {
  const c = await register('broke_user');
  assert.equal((await call(c, 'POST', '/api/games/limbo/bet', { amount: '1', params: { target: 2 } })).statusCode, 400);
  await call(c, 'POST', '/api/wallet/deposit', { amount: '5000' });
  assert.equal((await call(c, 'POST', '/api/games/limbo/bet', { amount: '0.01', params: { target: 2 } })).statusCode, 400);
  assert.equal((await call(c, 'POST', '/api/games/limbo/bet', { amount: '1001', params: { target: 2 } })).statusCode, 400);
  assert.equal((await call(c, 'POST', '/api/games/limbo/bet', { amount: '1', params: { target: 0.5 } })).statusCode, 400);
  assert.equal((await call(c, 'POST', '/api/games/keno/bet', { amount: '1', params: { picks: [1, 1], risk: 'low' } })).statusCode, 400);
  assert.equal((await call(c, 'POST', '/api/games/plinko/bet', { amount: '1', params: { rows: 8, risk: '__proto__' } })).statusCode, 400);
});

test('concurrent bets never overdraw the wallet', async () => {
  const c = await register('race_user');
  await call(c, 'POST', '/api/wallet/deposit', { amount: '10' });
  const results = await Promise.all(
    Array.from({ length: 20 }, () => call(c, 'POST', '/api/games/limbo/bet', { amount: '1', params: { target: 1000000 } })),
  );
  const ok = results.filter((r) => r.statusCode === 200).length;
  assert.ok(ok <= 10 + 0, `only 10 bets fit, ${ok} succeeded`);
  assert.ok((await balance(c)) >= 0n);
  await ledgerMatches(c);
  const nonces = await db.query('SELECT count(DISTINCT (seed_id, nonce))::int AS n, count(*)::int AS t FROM bets WHERE user_id = $1', [c.id]);
  assert.equal(nonces.rows[0].n, nonces.rows[0].t, 'every bet uses a unique nonce');
});

test('withdrawals need KYC; admin rejection refunds', async () => {
  const c = await register('cashout_user');
  await call(c, 'POST', '/api/wallet/deposit', { amount: '100' });
  assert.equal((await call(c, 'POST', '/api/wallet/withdraw', { amount: '50', destination: 'test-dest' })).statusCode, 403);
  await db.query("UPDATE users SET kyc_status = 'verified' WHERE id = $1", [c.id]);
  const w = await call(c, 'POST', '/api/wallet/withdraw', { amount: '50', destination: 'test-dest' });
  assert.equal(w.statusCode, 200, w.body);
  assert.equal(await balance(c), 5000n);

  const admin = await register('admin_user');
  assert.equal((await call(admin, 'GET', '/api/admin/withdrawals')).statusCode, 403);
  await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
  const list = (await call(admin, 'GET', '/api/admin/withdrawals')).json();
  assert.equal(list.withdrawals.length, 1);
  const rej = await call(admin, 'POST', `/api/admin/withdrawals/${w.json().withdrawalId}/reject`, { note: 'test' });
  assert.equal(rej.statusCode, 200, rej.body);
  assert.equal(await balance(c), 10000n);
  assert.equal((await call(admin, 'POST', `/api/admin/withdrawals/${w.json().withdrawalId}/reject`, {})).statusCode, 400);
  await ledgerMatches(c);
});

test('responsible gaming: loss limit, deposit limit and self-exclusion', async () => {
  const c = await register('rg_user');
  await call(c, 'POST', '/api/wallet/deposit', { amount: '100' });
  const set = await call(c, 'PUT', '/api/account/limits', { dailyDeposit: '120', dailyLoss: '2' });
  assert.equal(set.statusCode, 200, set.body);
  assert.equal((await call(c, 'POST', '/api/wallet/deposit', { amount: '30' })).statusCode, 403);
  // Losing limbo bets (target 1,000,000 almost never hits) until the loss limit blocks.
  let blocked = false;
  const codes: number[] = [];
  for (let i = 0; i < 5 && !blocked; i++) {
    const r = await call(c, 'POST', '/api/games/limbo/bet', { amount: '1', params: { target: 1000000 } });
    codes.push(r.statusCode);
    blocked = r.statusCode === 403 && r.json().error === 'loss_limit';
  }
  assert.ok(blocked, `loss limit should block the third $1 loss (got ${codes.join(',')})`);
  // Raising a limit is delayed, not immediate.
  const raise = (await call(c, 'PUT', '/api/account/limits', { dailyDeposit: '120', dailyLoss: '500' })).json();
  assert.equal(raise.limits.daily_loss, '200');
  assert.equal(raise.limits.pending_daily_loss, '50000');
  await call(c, 'POST', '/api/account/self-exclude', { days: 7 });
  const ex = await call(c, 'POST', '/api/games/coinflip/bet', { amount: '1', params: { side: 'heads' } });
  assert.equal(ex.statusCode, 403);
  assert.equal(ex.json().error, 'self_excluded');
});
