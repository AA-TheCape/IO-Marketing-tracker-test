import 'server-only';
import { Pool } from 'pg';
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

// Callers use getPool().query(sql, [values]) so all user-supplied data is bound.
