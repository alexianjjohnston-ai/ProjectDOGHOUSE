import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  createFloatStream, describeFeatures, getSlot, minePositions, minesMultiplier, payoutFor, payScaleFor,
  playCoinflip, playDice, playKeno, playLimbo, playPlinko, playWheel, slotStats, spinSlot, SLOTS, MINES_TILES,
  RTP, type FloatStream,
} from '@dh/shared';
import { tx } from '../db.js';
import { requireUser } from '../app.js';
import { checkStake, placeBet, type PlayOutcome } from '../lib/bets.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { lockWallet, post } from '../lib/ledger.js';
import { assertCanBet } from '../lib/rg.js';
import { lockActiveSeed, rotateSeed, takeNonce } from '../lib/seeds.js';
import { Currency, Money } from './wallet.js';

const Risk = z.enum(['low', 'medium', 'high']);
const GAME_PARAMS = {
  dice: z.object({ target: z.number(), direction: z.enum(['over', 'under']) }),
  limbo: z.object({ target: z.number() }),
  coinflip: z.object({ side: z.enum(['heads', 'tails']) }),
  plinko: z.object({ rows: z.number().int(), risk: Risk }),
  keno: z.object({ picks: z.array(z.number().int()).max(10), risk: Risk }),
  wheel: z.object({ segments: z.number().int(), risk: Risk }),
} as const;
type InstantGame = keyof typeof GAME_PARAMS;

function instant(game: InstantGame, params: unknown) {
  const p = GAME_PARAMS[game].parse(params);
  return (next: FloatStream): PlayOutcome<unknown> => {
    const r =
      game === 'dice' ? playDice(next, p as z.infer<(typeof GAME_PARAMS)['dice']>)
      : game === 'limbo' ? playLimbo(next, p as z.infer<(typeof GAME_PARAMS)['limbo']>)
      : game === 'coinflip' ? playCoinflip(next, p as z.infer<(typeof GAME_PARAMS)['coinflip']>)
      : game === 'plinko' ? playPlinko(next, p as z.infer<(typeof GAME_PARAMS)['plinko']>)
      : game === 'keno' ? playKeno(next, p as z.infer<(typeof GAME_PARAMS)['keno']>)
      : playWheel(next, p as z.infer<(typeof GAME_PARAMS)['wheel']>);
    return { multiplier: r.multiplier, result: r, stored: r };
  };
}

const betLimit = { config: { rateLimit: { max: 25, timeWindow: '5 seconds' } } };

const routes: FastifyPluginAsync = async (app) => {
  // ---------------------------------------------------------------- Provably fair seeds
  app.get('/fair', async (req) => {
    const u = requireUser(req);
    const active = await tx(app.db, (c) => lockActiveSeed(c, u.id));
    const prev = await app.db.query(
      `SELECT id, server_seed, server_seed_hash, client_seed, nonce, created_at, revealed_at FROM seeds
       WHERE user_id = $1 AND NOT active ORDER BY id DESC LIMIT 20`,
      [u.id],
    );
    return {
      active: { id: active.id, serverSeedHash: active.server_seed_hash, clientSeed: active.client_seed, nonce: active.nonce },
      previous: prev.rows,
    };
  });

  app.post('/fair/rotate', async (req) => {
    const u = requireUser(req);
    const body = z.object({ clientSeed: z.string().trim().min(1).max(64).regex(/^[\x21-\x7e]+$/, 'printable ASCII only').optional() }).parse(req.body ?? {});
    const { previous, next } = await tx(app.db, (c) => rotateSeed(c, u.id, body.clientSeed));
    return {
      revealed: { id: previous.id, serverSeed: previous.server_seed, serverSeedHash: previous.server_seed_hash, clientSeed: previous.client_seed, nonce: previous.nonce },
      active: { id: next.id, serverSeedHash: next.server_seed_hash, clientSeed: next.client_seed, nonce: next.nonce },
    };
  });

  // ---------------------------------------------------------------- Instant originals
  app.post('/games/:game/bet', betLimit, async (req) => {
    const u = requireUser(req);
    const { game } = z.object({ game: z.enum(['dice', 'limbo', 'coinflip', 'plinko', 'keno', 'wheel']) }).parse(req.params);
    const body = z.object({ amount: Money, currency: Currency, params: z.unknown() }).parse(req.body);
    const play = instant(game, body.params);
    return placeBet(app.db, app.config, { userId: u.id, game, currency: body.currency, amount: body.amount, params: body.params as object }, play);
  });

  // ---------------------------------------------------------------- Mines (multi-step)
  const publicRound = (r: { id: bigint; amount: bigint; currency: string; mines: number; revealed: number[]; status: string }) => ({
    id: r.id,
    amount: r.amount,
    currency: r.currency,
    mines: r.mines,
    revealed: r.revealed,
    status: r.status,
    multiplier: minesMultiplier(r.mines, r.revealed.length),
    nextMultiplier: r.revealed.length < MINES_TILES - r.mines ? minesMultiplier(r.mines, r.revealed.length + 1) : null,
  });

  app.get('/games/mines/active', async (req) => {
    const u = requireUser(req);
    const r = await app.db.query('SELECT * FROM mines_rounds WHERE user_id = $1 AND status = $2', [u.id, 'active']);
    return { round: r.rows[0] ? publicRound(r.rows[0]) : null };
  });

  app.post('/games/mines/start', betLimit, async (req) => {
    const u = requireUser(req);
    const body = z.object({ amount: Money, currency: Currency, mines: z.number().int().min(1).max(24) }).parse(req.body);
    checkStake(app.config, body.amount);
    return tx(app.db, async (c) => {
      const bal = await lockWallet(c, u.id, body.currency);
      if (bal < body.amount) throw badRequest('Insufficient balance.', 'insufficient_balance');
      await assertCanBet(c, u.id, body.currency, body.amount);
      const open = await c.query('SELECT 1 FROM mines_rounds WHERE user_id = $1 AND status = $2', [u.id, 'active']);
      if (open.rowCount) throw conflict('You already have a Mines round in progress.', 'round_active');
      const seed = await takeNonce(c, u.id);
      const mines = minePositions(createFloatStream(seed.server_seed, seed.client_seed, Number(seed.nonce)), body.mines);
      const r = await c.query(
        `INSERT INTO mines_rounds (user_id, currency, amount, mines, mine_positions, seed_id, nonce)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [u.id, body.currency, body.amount, body.mines, mines, seed.id, seed.nonce],
      );
      const balance = await post(c, { userId: u.id, currency: body.currency, amount: -body.amount, kind: 'bet', refType: 'mines_round', refId: r.rows[0].id });
      return { round: publicRound(r.rows[0]), balance, serverSeedHash: seed.server_seed_hash, clientSeed: seed.client_seed, nonce: seed.nonce };
    });
  });

  /** Close a round: write the bet row, pay out if won. Caller holds the wallet lock. */
  async function settleMines(c: import('../db.js').Tx, round: any, status: 'won' | 'lost', revealed: number[]) {
    const mult = status === 'won' ? minesMultiplier(round.mines, revealed.length) : 0;
    let payout = payoutFor(round.amount, mult);
    if (payout > app.config.MAX_PAYOUT) payout = app.config.MAX_PAYOUT;
    const result = { mines: round.mine_positions, revealed, status };
    const bet = await c.query<{ id: bigint }>(
      `INSERT INTO bets (user_id, game, currency, amount, payout, multiplier, seed_id, nonce, params, result)
       VALUES ($1, 'mines', $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [round.user_id, round.currency, round.amount, payout, mult, round.seed_id, round.nonce, JSON.stringify({ mines: round.mines }), JSON.stringify(result)],
    );
    await c.query('UPDATE mines_rounds SET status = $2, revealed = $3, bet_id = $4 WHERE id = $1', [round.id, status, revealed, bet.rows[0]!.id]);
    let balance: bigint | undefined;
    if (payout > 0n) balance = await post(c, { userId: round.user_id, currency: round.currency, amount: payout, kind: 'win', refType: 'bet', refId: bet.rows[0]!.id });
    return { payout, multiplier: mult, mines: round.mine_positions as number[], balance, betId: bet.rows[0]!.id };
  }

  async function lockRound(c: import('../db.js').Tx, userId: bigint) {
    const peek = await c.query<{ currency: string }>('SELECT currency FROM mines_rounds WHERE user_id = $1 AND status = $2', [userId, 'active']);
    if (!peek.rows[0]) throw notFound('No Mines round in progress.');
    await lockWallet(c, userId, peek.rows[0].currency); // wallet first, then the round
    const r = await c.query('SELECT * FROM mines_rounds WHERE user_id = $1 AND status = $2 FOR UPDATE', [userId, 'active']);
    if (!r.rows[0]) throw notFound('No Mines round in progress.');
    return r.rows[0];
  }

  app.post('/games/mines/reveal', betLimit, async (req) => {
    const u = requireUser(req);
    const { tile } = z.object({ tile: z.number().int().min(0).max(MINES_TILES - 1) }).parse(req.body);
    return tx(app.db, async (c) => {
      const round = await lockRound(c, u.id);
      const revealed: number[] = round.revealed;
      if (revealed.includes(tile)) throw badRequest('Tile already revealed.');
      const next = [...revealed, tile];
      if ((round.mine_positions as number[]).includes(tile)) {
        const s = await settleMines(c, round, 'lost', next);
        return { hit: true, round: { ...publicRound({ ...round, revealed: next, status: 'lost' }), mines: s.mines }, betId: s.betId };
      }
      if (next.length === MINES_TILES - round.mines) {
        const s = await settleMines(c, round, 'won', next);
        return { hit: false, round: { ...publicRound({ ...round, revealed: next, status: 'won' }), mines: s.mines }, payout: s.payout, balance: s.balance, betId: s.betId };
      }
      await c.query('UPDATE mines_rounds SET revealed = $2 WHERE id = $1', [round.id, next]);
      return { hit: false, round: publicRound({ ...round, revealed: next }) };
    });
  });

  app.post('/games/mines/cashout', betLimit, async (req) => {
    const u = requireUser(req);
    return tx(app.db, async (c) => {
      const round = await lockRound(c, u.id);
      if (round.revealed.length === 0) throw badRequest('Reveal at least one tile before cashing out.');
      const s = await settleMines(c, round, 'won', round.revealed);
      return { round: { ...publicRound({ ...round, status: 'won' }), mines: s.mines }, payout: s.payout, balance: s.balance, betId: s.betId };
    });
  });

  // ---------------------------------------------------------------- Slots
  const slotSummary = SLOTS.map((s) => ({
    slug: s.slug, name: s.name, tagline: s.tagline, studio: s.studio, reels: s.reels, rows: s.rows, mode: s.mode,
    volatility: s.volatility, maxWin: s.maxWin, rtp: s.targetRtp, features: describeFeatures(s), style: s.style,
    cover: s.symbols.find((x) => x.id === 'h0')?.glyph,
  }));
  app.get('/slots', async () => ({ slots: slotSummary }));

  app.get('/slots/:slug', async (req) => {
    const { slug } = z.object({ slug: z.string().max(64) }).parse(req.params);
    const cfg = getSlot(slug);
    if (!cfg) throw notFound('Unknown slot.');
    return { slot: cfg, payScale: payScaleFor(slug), stats: slotStats(slug), features: describeFeatures(cfg) };
  });

  app.post('/slots/:slug/spin', betLimit, async (req) => {
    const u = requireUser(req);
    const { slug } = z.object({ slug: z.string().max(64) }).parse(req.params);
    const cfg = getSlot(slug);
    if (!cfg) throw notFound('Unknown slot.');
    const body = z.object({ amount: Money, currency: Currency }).parse(req.body);
    const scale = payScaleFor(slug);
    return placeBet(app.db, app.config, { userId: u.id, game: `slot:${slug}`, currency: body.currency, amount: body.amount, params: {} }, (next) => {
      const o = spinSlot(cfg, next, scale);
      // The full outcome is re-derivable from the seeds, so only a summary is stored.
      return { multiplier: o.multiplier, result: o, stored: { multiplier: o.multiplier, freeSpins: o.freeSpinsAwarded, capped: o.capped } };
    });
  });

  // ---------------------------------------------------------------- Bet history
  app.get('/bets/recent', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async () => {
    const r = await app.db.query(
      `SELECT b.id, u.username, b.game, b.currency, b.amount, b.payout, b.multiplier, b.created_at
       FROM bets b JOIN users u ON u.id = b.user_id ORDER BY b.id DESC LIMIT 30`,
    );
    return { bets: r.rows };
  });

  app.get('/bets/mine', async (req) => {
    const u = requireUser(req);
    const q = z.object({ before: z.coerce.bigint().optional() }).parse(req.query);
    const r = await app.db.query(
      `SELECT id, game, currency, amount, payout, multiplier, nonce, seed_id, created_at FROM bets
       WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT 50`,
      [u.id, q.before ?? null],
    );
    return { bets: r.rows };
  });

  app.get('/bets/:id', async (req) => {
    const u = requireUser(req);
    const { id } = z.object({ id: z.coerce.bigint() }).parse(req.params);
    const r = await app.db.query(
      `SELECT b.*, s.server_seed_hash, s.client_seed, CASE WHEN s.active THEN NULL ELSE s.server_seed END AS server_seed
       FROM bets b JOIN seeds s ON s.id = b.seed_id WHERE b.id = $1 AND b.user_id = $2`,
      [id, u.id],
    );
    if (!r.rows[0]) throw notFound('Bet not found.');
    return { bet: r.rows[0], houseEdge: 1 - RTP };
  });
};

export default routes;
