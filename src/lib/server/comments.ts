import 'server-only';
import { getPool } from './db';

export type TicketComment = {
  id: string;
  body: string;
  administrator_name: string | null;
  customer_name: string | null;
  created_at: Date;
};

type CommentRow = { comment_id: string | null; body: string | null; administrator_name: string | null; customer_name: string | null; created_at: Date | null };

function projectComments(rows: CommentRow[]): TicketComment[] {
  return rows.filter((row) => row.comment_id !== null).map((row) => ({
    id: row.comment_id!, body: row.body!, administrator_name: row.administrator_name,
    customer_name: row.customer_name, created_at: row.created_at!,
  }));
}

// The outer ticket row distinguishes a missing/deleted ticket from a ticket with no comments.
export async function listComments(ticketId: string): Promise<TicketComment[] | null> {
  const result = await getPool().query<CommentRow>(
    `SELECT c.id AS comment_id, c.body,
            a.email AS administrator_name, ca.email AS customer_name, c.created_at
     FROM tickets t
     LEFT JOIN ticket_comments c ON c.ticket_id = t.id
     LEFT JOIN administrators a ON a.id = c.administrator_id
     LEFT JOIN customer_accounts ca ON ca.id = c.customer_author_id
     WHERE t.id = $1 AND t.deleted_at IS NULL
     ORDER BY c.created_at ASC, c.id ASC`, [ticketId],
  );
  if (result.rows.length === 0) return null;
  return projectComments(result.rows);
}

// Ownership is checked in the database, not inferred from the ticket contact address.
// The ticket's outer row still distinguishes an empty history from inaccessible tickets.
export async function listCustomerComments(ticketId: string, customerId: string): Promise<TicketComment[] | null> {
  const result = await getPool().query<CommentRow>(
    `SELECT c.id AS comment_id, c.body,
            a.email AS administrator_name, ca.email AS customer_name, c.created_at
     FROM tickets t
     LEFT JOIN ticket_comments c ON c.ticket_id = t.id
     LEFT JOIN administrators a ON a.id = c.administrator_id
     LEFT JOIN customer_accounts ca ON ca.id = c.customer_author_id
     WHERE t.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL
     ORDER BY c.created_at ASC, c.id ASC`, [ticketId, customerId],
  );
  if (result.rows.length === 0) return null;
  return projectComments(result.rows);
}

// Lock the active ticket so a concurrent soft-delete cannot slip between the check and insert.
export async function createComment(ticketId: string, administratorId: string, body: string): Promise<TicketComment | null> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const ticket = await client.query('SELECT id FROM tickets WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [ticketId]);
    if (ticket.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }
    const result = await client.query<TicketComment>(
      `WITH inserted AS (
         INSERT INTO ticket_comments (ticket_id, administrator_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, administrator_id, body, created_at
       )
       SELECT c.id, c.body, a.email AS administrator_name,
              NULL::text AS customer_name, c.created_at
       FROM inserted c JOIN administrators a ON a.id = c.administrator_id`,
      [ticketId, administratorId, body],
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}

// Lock the owned active ticket before inserting: reassignment and soft-delete update
// the same row and cannot race past the authorization check. Never mutate history.
export async function createCustomerComment(ticketId: string, customerId: string, body: string): Promise<TicketComment | null> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const ticket = await client.query(
      'SELECT id FROM tickets WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL FOR UPDATE',
      [ticketId, customerId],
    );
    if (ticket.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }
    const result = await client.query<TicketComment>(
      `WITH inserted AS (
         INSERT INTO ticket_comments (ticket_id, customer_author_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, customer_author_id, body, created_at
       )
       SELECT c.id, c.body, NULL::text AS administrator_name,
              ca.email AS customer_name, c.created_at
       FROM inserted c JOIN customer_accounts ca ON ca.id = c.customer_author_id`,
      [ticketId, customerId, body],
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}
