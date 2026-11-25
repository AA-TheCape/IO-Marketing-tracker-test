import { requireCustomer } from '@/lib/server/auth';
import { ticketResponse } from '@/lib/server/ticket-request';
import { validTicketId } from '@/lib/server/ticket-validation';
import { getCustomerTicket } from '@/lib/server/customer-tickets';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const customer = await requireCustomer(request);
  if (customer instanceof Response) return customer;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  const ticket = await getCustomerTicket(customer.id, id);
  return ticket ? ticketResponse({ ticket }) : ticketResponse({ error: 'Ticket not found' }, 404);
}
