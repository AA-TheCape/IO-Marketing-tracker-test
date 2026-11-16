import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { readTicketBody, ticketResponse } from '@/lib/server/ticket-request';
import { validTicketId, validateTicketBody } from '@/lib/server/ticket-validation';
import { deleteTicket, getTicket, updateTicket } from '@/lib/server/tickets';

type Context = { params: Promise<{ id: string }> };
const notFound = () => ticketResponse({ error: 'Ticket not found' }, 404);

export async function GET(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  const ticket = await getTicket(id);
  return ticket ? ticketResponse({ ticket }) : notFound();
}

export async function PATCH(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  let body: unknown;
  try { body = await readTicketBody(request); }
  catch { return ticketResponse({ error: 'Invalid ticket body' }, 400); }
  const patch = validateTicketBody(body, 'patch');
  if (!patch) return ticketResponse({ error: 'Invalid ticket body' }, 400);
  const ticket = await updateTicket(id, patch);
  return ticket ? ticketResponse({ ticket }) : notFound();
}

export async function DELETE(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  const ticket = await deleteTicket(id);
  return ticket ? ticketResponse({ ticket }) : notFound();
}
