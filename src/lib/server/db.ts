import 'server-only';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { getServerConfig } from './config';

// A single process-wide pool also survives Next.js development module reloads.
const globalPool = globalThis as typeof globalThis & { __marketingTrackerPool?: Pool };

export function getPool(): Pool {
  if (!globalPool.__marketingTrackerPool) {
    const { databaseUrl, databaseCaCert } = getServerConfig();
    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: { ca: databaseCaCert, rejectUnauthorized: true },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', () => {
      // Idle connections can fail; pg discards them. Do not print connection secrets.
      console.error('An idle PostgreSQL connection failed');
    });
    globalPool.__marketingTrackerPool = pool;
  }
  return globalPool.__marketingTrackerPool;
}

/** Bound application queries share the ticket and campaign pool. */
export function query<T extends QueryResultRow = QueryResultRow>(text: string, values: readonly unknown[] = []): Promise<QueryResult<T>> {
  return getPool().query<T>(text, [...values]);
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}
