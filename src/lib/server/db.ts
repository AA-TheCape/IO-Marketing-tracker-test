import "server-only";

import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getDatabaseConfig } from "./config";

// Application traffic uses DATABASE_URL only. Migration credentials are never read here.
// Keep the pool small per application instance; close idle clients and bound connection waits.
let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      ...getDatabaseConfig(),
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    // Prevent an idle-client error from becoming an unhandled EventEmitter error.
    pool.on("error", (error) => console.error("PostgreSQL idle client error", error));
  }
  return pool;
}

/** Parameterized application queries; callers supply placeholders and values. */
export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: readonly unknown[] = [],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, [...values]);
}

/** Use a dedicated client for a multi-statement transaction, never pool.query. */
export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discard = true;
      console.error("PostgreSQL rollback failed", rollbackError);
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
