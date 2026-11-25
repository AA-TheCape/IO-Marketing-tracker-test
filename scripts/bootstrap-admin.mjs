import pg from 'pg';
import { hashPassword } from '../src/lib/server/auth-primitives.mjs';
import { connectionSettings } from './migrate.mjs';

// Supply ADMIN_EMAIL via environment and password as a single line on stdin.
// Never accept secrets on the command line, write them to disk or print them.
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set ADMIN_EMAIL to a valid administrator email');
  }
  let password = '';
  for await (const chunk of process.stdin) {
    password += chunk.toString('utf8');
    if (Buffer.byteLength(password) > 1026) throw new Error('Password input too long');
  }
  password = password.replace(/\r?\n$/, '');
  const passwordHash = await hashPassword(password);
  password = '';
  const client = new pg.Client(connectionSettings('application'));
  await client.connect();
  try {
    await client.query('BEGIN');
    try {
      // Serialize parallel bootstrap attempts. No credential rotation or second account.
      await client.query('SELECT pg_advisory_xact_lock(513902, 2)');
      const { rows } = await client.query('SELECT id FROM administrators LIMIT 1');
      if (rows.length) throw new Error('Administrator already provisioned; bootstrap cannot run again');
      await client.query('INSERT INTO administrators (email, password_hash) VALUES ($1, $2)', [email, passwordHash]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    await client.end();
  }
  console.log('Administrator provisioned');
}

main().catch(() => {
  // Avoid printing database URLs, passwords or driver error details.
  console.error('Administrator provisioning failed (check setup, migrations and existing account)');
  process.exitCode = 1;
});
