import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { readTicketBody, ticketResponse } from '@/lib/server/ticket-request';
import { validateTicketBody, validateTicketList } from '@/lib/server/ticket-validation';
import { createTicket, listTickets } from '@/lib/server/tickets';

export async function GET(request: Request) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const query = validateTicketList(new URL(request.url).searchParams);
  if (!query) return ticketResponse({ error: 'Invalid ticket filters' }, 400);
  return ticketResponse(await listTickets(query));
}

export async function POST(request: Request) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  let body: unknown;
  try { body = await readTicketBody(request); }
  catch { return ticketResponse({ error: 'Invalid ticket body' }, 400); }
  const input = validateTicketBody(body, 'create');
  if (!input) return ticketResponse({ error: 'Invalid ticket body' }, 400);
  return ticketResponse({ ticket: await createTicket(input) }, 201);
}
