export type CustomerTicket = {
  id: string; customer_name: string; customer_email: string; customer_phone: string | null;
  subject: string; description: string; status: string; priority: string;
  created_at: string; updated_at: string;
};
export type CustomerTicketList = { tickets: CustomerTicket[]; page: number; pageSize: number; total: number; totalPages: number };

export const statusLabel = (value: string) => ({ open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' })[value as 'open'] ?? value;
export const priorityLabel = (value: string) => ({ low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' })[value as 'low'] ?? value;

export class CustomerRequestError extends Error {
  constructor(public status: number) {
    super(status === 404 ? 'Ticket not found or unavailable.' : status === 400 ? 'Check your information and try again.' : 'Request failed. Try again.');
  }
}

export async function customerRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: 'same-origin' });
  if (response.status === 401) {
    window.location.assign('/customer/sign-in');
    throw new Error('Your session has expired. Sign in again.');
  }
  if (!response.ok) throw new CustomerRequestError(response.status);
  return response.json() as Promise<T>;
}
