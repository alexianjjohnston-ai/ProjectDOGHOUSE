import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import {
  createFloatStream, createSimStream, generateFloats, hashServerSeed, pickDistinct,
  diceMultiplier, playDice, playLimbo, plinkoRtp, kenoRtp, wheelTable, minesMultiplier, minePositions,
  RISKS, WHEEL_SEGMENTS, RTP, SLOTS, spinSlot, payScaleFor, slotStats, payoutFor, parseMoney, formatMoney,
  GameParamError,
} from '../src/index.js';

const SERVER = 'a'.repeat(64);
const CLIENT = 'player-seed';

test('server seed hash matches node sha256', () => {
  assert.equal(hashServerSeed(SERVER), createHash('sha256').update(SERVER).digest('hex'));
});

test('floats come from HMAC-SHA256(serverSeed, client:nonce:round)', () => {
  const d0 = createHmac('sha256', SERVER).update(`${CLIENT}:7:0`).digest();
  const d1 = createHmac('sha256', SERVER).update(`${CLIENT}:7:1`).digest();
  const toF = (b: Buffer, o: number) => b[o]! / 256 + b[o + 1]! / 256 ** 2 + b[o + 2]! / 256 ** 3 + b[o + 3]! / 256 ** 4;
  const floats = generateFloats(SERVER, CLIENT, 7, 10);
  assert.equal(floats[0], toF(d0, 0));
  assert.equal(floats[7], toF(d0, 28));
  assert.equal(floats[8], toF(d1, 0));
  assert.ok(floats.every((f) => f >= 0 && f < 1));
});

test('streams are deterministic and nonce-sensitive', () => {
  const a = createFloatStream(SERVER, CLIENT, 1);
  const b = createFloatStream(SERVER, CLIENT, 1);
  const c = createFloatStream(SERVER, CLIENT, 2);
  assert.equal(a(), b());
  assert.notEqual(createFloatStream(SERVER, CLIENT, 1)(), c());
});

test('pickDistinct returns unique in-range indices', () => {
  const r = pickDistinct(createSimStream(3), 25, 24);
  assert.equal(new Set(r).size, 24);
  assert.ok(r.every((i) => i >= 0 && i < 25));
});

test('dice: multiplier encodes 1% edge and rejects bad targets', () => {
  assert.equal(diceMultiplier({ target: 50, direction: 'under' }), 1.98);
  assert.throws(() => playDice(createSimStream(1), { target: 99.5, direction: 'under' }), GameParamError);
  let ev = 0;
  const next = createSimStream(42);
  const n = 400_000;
  for (let i = 0; i < n; i++) ev += playDice(next, { target: 25, direction: 'over' }).multiplier;
  assert.ok(Math.abs(ev / n - RTP) < 0.01, `dice EV ${ev / n}`);
});

test('limbo: simulated EV ~ 99%', () => {
  let ev = 0;
  const next = createSimStream(7);
  const n = 400_000;
  for (let i = 0; i < n; i++) ev += playLimbo(next, { target: 2 }).multiplier;
  assert.ok(Math.abs(ev / n - RTP) < 0.01, `limbo EV ${ev / n}`);
});

test('plinko, keno and wheel tables return 98–99% exactly', () => {
  for (const risk of RISKS) {
    for (let rows = 8; rows <= 16; rows++) {
      const r = plinkoRtp(rows, risk);
      assert.ok(r <= RTP + 1e-9 && r > 0.975, `plinko ${rows} ${risk} ${r}`);
    }
    for (let k = 1; k <= 10; k++) {
      const r = kenoRtp(k, risk);
      assert.ok(r <= RTP + 1e-9 && r > 0.975, `keno ${k} ${risk} ${r}`);
    }
    for (const seg of WHEEL_SEGMENTS) {
      const t = wheelTable(seg, risk);
      const r = t.reduce((a, b) => a + b, 0) / seg;
      assert.ok(r <= RTP + 1e-9 && r > 0.975, `wheel ${seg} ${risk} ${r}`);
    }
  }
});

test('mines: first pick with 1 mine pays 0.99 * 25/24, board is valid', () => {
  assert.equal(minesMultiplier(1, 1), Math.floor(RTP * (25 / 24) * 10000) / 10000);
  const pos = minePositions(createSimStream(9), 5);
  assert.equal(pos.length, 5);
  assert.equal(new Set(pos).size, 5);
});

test('there are 100 unique, calibrated slots', () => {
  assert.equal(SLOTS.length, 100);
  assert.equal(new Set(SLOTS.map((s) => s.slug)).size, 100);
  assert.equal(new Set(SLOTS.map((s) => s.name)).size, 100);
  for (const s of SLOTS) {
    assert.match(s.slug, /^[a-z0-9-]+$/);
    const st = slotStats(s.slug);
    assert.ok(st, `${s.slug} missing calibration`);
    // Within 4 standard errors (plus 1.5% for cap effects) of the 96% target.
    assert.ok(Math.abs(st.rtp - s.targetRtp) < 4 * st.rtpStdErr + 0.015, `${s.slug} rtp ${st.rtp} ± ${st.rtpStdErr}`);
  }
});

test('slot spins are deterministic from the seed pair and respect max win', () => {
  for (const s of SLOTS.slice(0, 12)) {
    const a = spinSlot(s, createFloatStream(SERVER, CLIENT, 5), payScaleFor(s.slug));
    const b = spinSlot(s, createFloatStream(SERVER, CLIENT, 5), payScaleFor(s.slug));
    assert.deepEqual(a, b);
    assert.ok(a.multiplier <= s.maxWin);
    assert.equal(a.base.steps[0]!.grid.length, s.reels);
    assert.equal(a.base.steps[0]!.grid[0]!.length, s.rows);
  }
});

test('money helpers', () => {
  assert.equal(payoutFor(1000n, 1.98), 1980n);
  assert.equal(payoutFor(333n, 0.3333), 110n);
  assert.equal(parseMoney('12.5'), 1250n);
  assert.equal(parseMoney('1e5'), null);
  assert.equal(formatMoney(123456789n), '$1,234,567.89');
});
