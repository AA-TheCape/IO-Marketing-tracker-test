import 'server-only';
import { getPool } from './db';
import { hashPassword } from './auth-primitives.mjs';

export type AccountSummary = { id: string; email: string; created_at: string };

export async function listCustomerAccounts(page: number) {
  const result = await getPool().query<AccountSummary>(
    `SELECT id, email, created_at FROM customer_accounts ORDER BY created_at DESC, id DESC LIMIT 21 OFFSET $1`,
    [(page - 1) * 20],
  );
  return { accounts: result.rows.slice(0, 20), page, hasNext: result.rows.length > 20 };
}

export async function provisionCustomer(email: string, password: string): Promise<AccountSummary> {
  const passwordHash = await hashPassword(password);
  const result = await getPool().query<AccountSummary>(
    `INSERT INTO customer_accounts (email, password_hash) VALUES ($1, $2)
     RETURNING id, email, created_at`,
    [email, passwordHash],
  );
  return result.rows[0];
}

export async function rotateCustomerCredential(id: string, password: string): Promise<boolean> {
  const passwordHash = await hashPassword(password);
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // The row update locks the account until the session revocation commits.
    const result = await client.query(
      `UPDATE customer_accounts SET password_hash = $2 WHERE id = $1 RETURNING id`,
      [id, passwordHash],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `UPDATE customer_sessions SET revoked_at = now()
       WHERE customer_id = $1 AND revoked_at IS NULL`,
      [id],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
