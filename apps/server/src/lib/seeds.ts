import { hashServerSeed } from '@dh/shared';
import type { Tx } from '../db.js';
import { conflict } from './errors.js';
import { newClientSeed, newServerSeed } from './security.js';

export interface SeedRow {
  id: bigint;
  server_seed: string;
  server_seed_hash: string;
  client_seed: string;
  nonce: bigint;
}

async function createSeed(c: Tx, userId: bigint, clientSeed?: string): Promise<SeedRow> {
  const server = newServerSeed();
  const r = await c.query<SeedRow>(
    `INSERT INTO seeds (user_id, server_seed, server_seed_hash, client_seed) VALUES ($1, $2, $3, $4)
     RETURNING id, server_seed, server_seed_hash, client_seed, nonce`,
    [userId, server, hashServerSeed(server), clientSeed ?? newClientSeed()],
  );
  return r.rows[0]!;
}

/** Lock the active seed pair (creating one on first use). */
export async function lockActiveSeed(c: Tx, userId: bigint): Promise<SeedRow> {
  const r = await c.query<SeedRow>(
    'SELECT id, server_seed, server_seed_hash, client_seed, nonce FROM seeds WHERE user_id = $1 AND active FOR UPDATE',
    [userId],
  );
  return r.rows[0] ?? createSeed(c, userId);
}

/** Reserve the next nonce for a bet. */
export async function takeNonce(c: Tx, userId: bigint): Promise<SeedRow> {
  const seed = await lockActiveSeed(c, userId);
  await c.query('UPDATE seeds SET nonce = nonce + 1 WHERE id = $1', [seed.id]);
  return seed;
}

/**
 * Reveal the current server seed and start a new pair. Not allowed while a Mines round is
 * open, because revealing the seed would reveal the mine positions.
 */
export async function rotateSeed(c: Tx, userId: bigint, clientSeed?: string) {
  const current = await lockActiveSeed(c, userId);
  const open = await c.query('SELECT 1 FROM mines_rounds WHERE user_id = $1 AND status = $2', [userId, 'active']);
  if (open.rowCount) throw conflict('Finish your Mines round before rotating seeds.', 'round_active');
  await c.query('UPDATE seeds SET active = false, revealed_at = now() WHERE id = $1', [current.id]);
  const next = await createSeed(c, userId, clientSeed ?? current.client_seed);
  return { previous: current, next };
}
