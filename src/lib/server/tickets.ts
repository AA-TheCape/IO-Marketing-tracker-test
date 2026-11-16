import 'server-only';
import { getPool } from './db';
import { searchPattern, type TicketInput, type TicketListInput, type TicketPatch } from './ticket-validation';

export type Ticket = TicketInput & {
  id: string;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  customer_id: string | null;
};

const columns = 'id, customer_name, customer_email, customer_phone, subject, description, status, priority, created_at, updated_at, deleted_at, customer_id';

export async function listTickets(input: TicketListInput) {
  const values: unknown[] = [];
  const predicates = ['deleted_at IS NULL'];
  if (input.search !== null) {
    values.push(searchPattern(input.search));
    predicates.push(`(customer_name ILIKE $${values.length} ESCAPE '\\' OR customer_email ILIKE $${values.length} ESCAPE '\\' OR subject ILIKE $${values.length} ESCAPE '\\' OR description ILIKE $${values.length} ESCAPE '\\')`);
  }
  if (input.status !== null) {
    values.push(input.status);
    predicates.push(`status = $${values.length}`);
  }
  if (input.priority !== null) {
    values.push(input.priority);
    predicates.push(`priority = $${values.length}`);
  }
  const where = predicates.join(' AND ');
  const count = await getPool().query<{ total: string }>(`SELECT count(*)::text AS total FROM tickets WHERE ${where}`, values);
  const total = Number(count.rows[0].total);
  const pageValues = [...values, input.pageSize, (input.page - 1) * input.pageSize];
  const result = await getPool().query<Ticket>(
    `SELECT ${columns} FROM tickets WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  );
  return { tickets: result.rows, page: input.page, pageSize: input.pageSize, total,
    totalPages: Math.ceil(total / input.pageSize) };
}

export async function createTicket(input: TicketInput): Promise<Ticket> {
  const result = await getPool().query<Ticket>(
    `INSERT INTO tickets (customer_name, customer_email, customer_phone, subject, description, status, priority)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${columns}`,
    [input.customer_name, input.customer_email, input.customer_phone, input.subject, input.description, input.status, input.priority],
  );
  return result.rows[0];
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const result = await getPool().query<Ticket>(
    `SELECT ${columns} FROM tickets WHERE id = $1 AND deleted_at IS NULL`, [id],
  );
  return result.rows[0] ?? null;
}

// Only keys admitted by validateTicketBody can reach this mapping. Identifiers are never supplied by a caller.
const mutableColumns: Record<keyof TicketInput, string> = {
  customer_name: 'customer_name', customer_email: 'customer_email', customer_phone: 'customer_phone',
  subject: 'subject', description: 'description', status: 'status', priority: 'priority',
};

export async function updateTicket(id: string, patch: TicketPatch): Promise<Ticket | null> {
  const keys = Object.keys(patch) as (keyof TicketPatch)[];
  const assignments = keys.map((key, index) => `${mutableColumns[key]} = $${index + 2}`);
  const result = await getPool().query<Ticket>(
    `UPDATE tickets SET ${assignments.join(', ')}, updated_at = now()
     WHERE id = $1 AND deleted_at IS NULL RETURNING ${columns}`,
    [id, ...keys.map((key) => patch[key])],
  );
  return result.rows[0] ?? null;
}

// Ownership changes only through the dedicated administrator route. The account
// check and active-ticket update are one statement, so a deleted account or ticket
// cannot be linked between validation and the write.
export async function linkTicketCustomer(id: string, customerId: string | null): Promise<Ticket | null> {
  const result = await getPool().query<Ticket>(
    `UPDATE tickets SET customer_id = $2, updated_at = now()
     WHERE tickets.id = $1 AND tickets.deleted_at IS NULL
       AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM customer_accounts WHERE id = $2::uuid))
     RETURNING ${columns}`,
    [id, customerId],
  );
  return result.rows[0] ?? null;
}

export async function deleteTicket(id: string): Promise<Ticket | null> {
  const result = await getPool().query<Ticket>(
    `UPDATE tickets SET deleted_at = now(), updated_at = now()
     WHERE id = $1 AND deleted_at IS NULL RETURNING ${columns}`, [id],
  );
  return result.rows[0] ?? null;
}
