import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function loadMigrations(directory = migrationsDir) {
  const entries = await readdir(directory);
  const sqlFiles = entries.filter((entry) => entry.endsWith('.sql'));
  if (sqlFiles.some((entry) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(entry))) {
    throw new Error('Invalid migration filename (expected 0001_name.sql)');
  }
  sqlFiles.sort();
  const migrations = [];
  for (const [index, name] of sqlFiles.entries()) {
    if (Number(name.slice(0, 4)) !== index + 1) {
      throw new Error('Migration sequence must start at 0001 and have no gaps or duplicate numbers');
    }
    const sql = await readFile(join(directory, name), 'utf8');
    if (!sql.trim()) throw new Error(`Empty migration: ${name}`);
    migrations.push({ name, sql, checksum: createHash('sha256').update(sql).digest('hex') });
  }
  if (migrations.length === 0) throw new Error('No migrations found');
  return migrations;
}

// The recorded sequence must be an exact prefix of the repository sequence.
// Never replay, reorder, change or silently skip migrations already applied.
export function pendingMigrations(migrations, applied) {
  if (applied.length > migrations.length) throw new Error('Database has migrations missing from this checkout');
  for (const [index, row] of applied.entries()) {
    if (row.name !== migrations[index].name || row.checksum !== migrations[index].checksum) {
      throw new Error(`Migration history differs at position ${index + 1}; restore the original files`);
    }
  }
  return migrations.slice(applied.length);
}

export function connectionSettings(role = 'migration') {
  const databaseUrl = role === 'application' ? process.env.DATABASE_URL : process.env.MIGRATION_DATABASE_URL;
  const ca = (role === 'application' ? process.env.DATABASE_CA_CERT : process.env.MIGRATION_DATABASE_CA_CERT)?.replace(/\\n/g, '\n');
  if (!databaseUrl || !ca?.includes('-----BEGIN CERTIFICATE-----') || !ca.includes('-----END CERTIFICATE-----')) {
    throw new Error('MIGRATION_DATABASE_URL and a PEM MIGRATION_DATABASE_CA_CERT are required');
  }
  let url;
  try { url = new URL(databaseUrl); } catch { throw new Error('Invalid DATABASE_URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2 || url.hash ||
      [...url.searchParams.keys()].some((key) => /^ssl/i.test(key))) {
    throw new Error('DATABASE_URL must specify a PostgreSQL database without TLS URL options');
  }
  return { connectionString: databaseUrl, ssl: { ca, rejectUnauthorized: true } };
}

export async function migrate() {
  const migrations = await loadMigrations();
  const client = new pg.Client(connectionSettings());
  await client.connect();
  try {
    await client.query('BEGIN');
    try {
      // Fixed, application-specific transaction lock serializes concurrent runner processes,
      // including the first run before the history table exists.
      await client.query('SELECT pg_advisory_xact_lock(513902, 1)');
      await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
      const { rows } = await client.query('SELECT name, checksum FROM schema_migrations ORDER BY name');
      const pending = pendingMigrations(migrations, rows);
      for (const migration of pending) {
        await client.query(migration.sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)',
          [migration.name, migration.checksum]);
      }
      await client.query('COMMIT');
      return pending.map(({ name }) => name);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  migrate().then((names) => console.log(names.length ? `Applied: ${names.join(', ')}` : 'Migrations up to date'))
    .catch((error) => { console.error('Migration failed:', error); process.exitCode = 1; });
}
