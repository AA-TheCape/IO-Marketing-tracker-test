import { requireCustomer, requireWriteOrigin } from '@/lib/server/auth';
import { readTicketBody, ticketResponse } from '@/lib/server/ticket-request';
import { validateCustomerTicketBody, validateCustomerTicketList } from '@/lib/server/ticket-validation';
import { createCustomerTicket, listCustomerTickets } from '@/lib/server/customer-tickets';

export async function GET(request: Request) {
  const customer = await requireCustomer(request);
  if (customer instanceof Response) return customer;
  const query = validateCustomerTicketList(new URL(request.url).searchParams);
  if (!query) return ticketResponse({ error: 'Invalid ticket filters' }, 400);
  return ticketResponse(await listCustomerTickets(customer.id, query));
}

export async function POST(request: Request) {
  const customer = await requireCustomer(request);
  if (customer instanceof Response) return customer;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  let body: unknown;
  try { body = await readTicketBody(request); }
  catch { return ticketResponse({ error: 'Invalid ticket body' }, 400); }
  const input = validateCustomerTicketBody(body);
  if (!input) return ticketResponse({ error: 'Invalid ticket body' }, 400);
  return ticketResponse({ ticket: await createCustomerTicket(customer.id, input) }, 201);
}
