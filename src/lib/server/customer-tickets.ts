import 'server-only';
import { getPool } from './db';
import type { TicketInput, TicketListInput } from './ticket-validation';
import type { Ticket } from './tickets';

// The customer-facing projection deliberately excludes internal ownership and soft-delete fields.
export type CustomerTicket = Omit<Ticket, 'deleted_at'>;
const columns = 'id, customer_name, customer_email, customer_phone, subject, description, status, priority, created_at, updated_at';

export async function createCustomerTicket(customerId: string, input: TicketInput): Promise<CustomerTicket> {
  const result = await getPool().query<CustomerTicket>(
    `INSERT INTO tickets (customer_id, customer_name, customer_email, customer_phone, subject, description, status, priority)
     VALUES ($1, $2, $3, $4, $5, $6, 'open', 'normal') RETURNING ${columns}`,
    [customerId, input.customer_name, input.customer_email, input.customer_phone, input.subject, input.description],
  );
  return result.rows[0];
}

export async function listCustomerTickets(customerId: string, input: Pick<TicketListInput, 'page' | 'pageSize'>) {
  const count = await getPool().query<{ total: string }>(
    'SELECT count(*)::text AS total FROM tickets WHERE customer_id = $1 AND deleted_at IS NULL', [customerId],
  );
  const total = Number(count.rows[0].total);
  const result = await getPool().query<CustomerTicket>(
    `SELECT ${columns} FROM tickets WHERE customer_id = $1 AND deleted_at IS NULL
     ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [customerId, input.pageSize, (input.page - 1) * input.pageSize],
  );
  return { tickets: result.rows, page: input.page, pageSize: input.pageSize, total,
    totalPages: Math.ceil(total / input.pageSize) };
}

export async function getCustomerTicket(customerId: string, id: string): Promise<CustomerTicket | null> {
  const result = await getPool().query<CustomerTicket>(
    `SELECT ${columns} FROM tickets WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL`,
    [id, customerId],
  );
  return result.rows[0] ?? null;
}
