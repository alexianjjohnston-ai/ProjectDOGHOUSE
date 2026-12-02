import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPool, tx, type Db } from './db.js';

function migrationsDir(): string {
  // Works from src/ (tsx) and dist/ (bundled): both sit next to ../migrations.
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');
}

export async function migrate(db: Db, log: (m: string) => void = console.log): Promise<void> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const files = (await readdir(migrationsDir())).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    await tx(db, async (c) => {
      // Serialise concurrent migrators.
      await c.query('SELECT pg_advisory_xact_lock(726354)');
      const done = await c.query('SELECT 1 FROM schema_migrations WHERE name = $1', [f]);
      if (done.rowCount) return;
      log(`applying ${f}`);
      await c.query(await readFile(path.join(migrationsDir(), f), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
    });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = createPool(url);
  migrate(db)
    .then(() => console.log('migrations up to date'))
    .finally(() => db.end());
}
