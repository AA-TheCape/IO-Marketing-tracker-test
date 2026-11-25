import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { readTicketBody, ticketResponse } from '@/lib/server/ticket-request';
import { validTicketId } from '@/lib/server/ticket-validation';
import { accountId } from '@/lib/server/customer-account-input.mjs';
import { linkTicketCustomer } from '@/lib/server/tickets';

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  let body: unknown;
  try { body = await readTicketBody(request); }
  catch { return ticketResponse({ error: 'Invalid link details' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !Object.hasOwn(body, 'customer_id')) {
    return ticketResponse({ error: 'Invalid link details' }, 400);
  }
  const customerId = (body as { customer_id: unknown }).customer_id;
  if (customerId !== null && (typeof customerId !== 'string' || !accountId(customerId))) {
    return ticketResponse({ error: 'Invalid customer account ID' }, 400);
  }
  const ticket = await linkTicketCustomer(id, customerId);
  return ticket ? ticketResponse({ ticket }) : ticketResponse({ error: 'Active ticket or customer account not found' }, 404);
}
