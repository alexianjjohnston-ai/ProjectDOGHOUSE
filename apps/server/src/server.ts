import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
await migrate(db, (m) => console.log(m));
const app = await buildApp(config, db);

// Expired sessions are cleaned hourly.
const sweep = setInterval(() => {
  db.query('DELETE FROM sessions WHERE expires_at < now()').catch((e) => app.log.warn(e, 'session sweep failed'));
}, 3600_000);
sweep.unref();

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  await db.end();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.HOST, port: config.PORT });
