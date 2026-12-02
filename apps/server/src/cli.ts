/**
 * Operator commands:
 *   npm run cli -- make-admin <username>
 *   npm run cli -- kyc <username> verified|rejected|none
 */
import { createPool } from './db.js';

const [cmd, username, arg] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const db = createPool(url);

try {
  if (cmd === 'make-admin' && username) {
    const r = await db.query("UPDATE users SET role = 'admin' WHERE lower(username) = lower($1)", [username]);
    console.log(r.rowCount ? `${username} is now an admin` : `no user named ${username}`);
  } else if (cmd === 'kyc' && username && ['verified', 'rejected', 'none'].includes(arg ?? '')) {
    const r = await db.query('UPDATE users SET kyc_status = $2 WHERE lower(username) = lower($1)', [username, arg]);
    console.log(r.rowCount ? `${username} KYC set to ${arg}` : `no user named ${username}`);
  } else {
    console.log('usage: npm run cli -- make-admin <username> | kyc <username> verified|rejected|none');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
