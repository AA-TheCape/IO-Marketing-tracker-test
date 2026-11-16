import type { TicketInput } from '@/lib/server/ticket-validation';

export type Ticket = TicketInput & { id: string; created_at: string; updated_at: string; customer_id: string | null };
export type TicketList = { tickets: Ticket[]; page: number; pageSize: number; total: number; totalPages: number };
export const statuses = [
  { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' },
] as const;
export const priorities = [
  { value: 'low', label: 'Low' }, { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' }, { value: 'urgent', label: 'Urgent' },
] as const;
export const statusLabel = (value: string) => statuses.find((item) => item.value === value)?.label ?? value;
export const priorityLabel = (value: string) => priorities.find((item) => item.value === value)?.label ?? value;

export function ticketQuery(filters: { search: string; status: string; priority: string; page: number }): string {
  const params = new URLSearchParams();
  const search = filters.search.trim().slice(0, 100);
  if (search) params.set('search', search);
  if (statuses.some((item) => item.value === filters.status)) params.set('status', filters.status);
  if (priorities.some((item) => item.value === filters.priority)) params.set('priority', filters.priority);
  params.set('page', String(Math.min(10000, Math.max(1, Math.trunc(filters.page) || 1))));
  params.set('pageSize', '20');
  return params.toString();
}

export async function ticketRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init });
  if (response.status === 401) {
    window.location.assign('/sign-in');
    throw new Error('Your session has expired. Sign in again.');
  }
  if (response.status === 404) throw new Error('Ticket not found. It may have been deleted.');
  if (!response.ok) throw new Error(response.status === 400 ? 'Check the ticket information and try again.' : 'Request failed. Try again.');
  return response.json() as Promise<T>;
}
