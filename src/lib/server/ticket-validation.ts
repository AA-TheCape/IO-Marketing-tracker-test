// Shared input contract for the administrator ticket API. No client-provided ownership is inferred
// from customer_email; it is only contact information.
export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export type TicketInput = {
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
};
export type TicketPatch = Partial<TicketInput>;
export type TicketListInput = {
  search: string | null;
  status: TicketStatus | null;
  priority: TicketPriority | null;
  page: number;
  pageSize: number;
};

const fields = ['customer_name', 'customer_email', 'customer_phone', 'subject', 'description', 'status', 'priority'] as const;
const limits: Record<string, [number, number]> = {
  customer_name: [1, 200], customer_email: [3, 320], customer_phone: [1, 50],
  subject: [1, 200], description: [1, 10000],
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validTicketId(id: string): boolean {
  return uuidPattern.test(id);
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateTicketBody(value: unknown, mode: 'create'): TicketInput | null;
export function validateTicketBody(value: unknown, mode: 'patch'): TicketPatch | null;
export function validateTicketBody(value: unknown, mode: 'create' | 'patch'): TicketInput | TicketPatch | null {
  if (!record(value)) return null;
  const keys = Object.keys(value);
  if ((mode === 'patch' && keys.length === 0) || keys.some((key) => !fields.includes(key as typeof fields[number]))) return null;
  if (mode === 'create' && ['customer_name', 'customer_email', 'subject', 'description'].some((key) => !Object.hasOwn(value, key))) return null;

  const data: Record<string, string | null> = {};
  for (const key of keys) {
    const input = value[key];
    if (key === 'customer_phone' && input === null) { data[key] = null; continue; }
    if (typeof input !== 'string') return null;
    if (key === 'status') {
      if (!TICKET_STATUSES.includes(input as TicketStatus)) return null;
    } else if (key === 'priority') {
      if (!TICKET_PRIORITIES.includes(input as TicketPriority)) return null;
    } else {
      const trimmed = input.trim();
      const [min, max] = limits[key];
      if (trimmed.length < min || trimmed.length > max || /\u0000/.test(trimmed) ||
        (key !== 'description' && /[\u0000-\u001f\u007f]/.test(trimmed))) return null;
      if (key === 'customer_email' && !emailPattern.test(trimmed)) return null;
      data[key] = trimmed;
      continue;
    }
    data[key] = input;
  }
  if (mode === 'create') {
    data.customer_phone ??= null;
    data.status ??= 'open';
    data.priority ??= 'normal';
  }
  return data as TicketInput | TicketPatch;
}

// Customer submissions cannot supply administrative fields or ownership, even when
// their values happen to match the defaults. Contact email is not an identity.
export function validateCustomerTicketBody(value: unknown): TicketInput | null {
  if (!record(value) || Object.keys(value).some((key) =>
    !['customer_name', 'customer_email', 'customer_phone', 'subject', 'description'].includes(key))) return null;
  const input = validateTicketBody(value, 'create');
  return input ? { ...input, status: 'open', priority: 'normal' } : null;
}

export function validateCustomerTicketList(params: URLSearchParams): Pick<TicketListInput, 'page' | 'pageSize'> | null {
  for (const key of params.keys()) if (key !== 'page' && key !== 'pageSize') return null;
  const input = validateTicketList(params);
  return input ? { page: input.page, pageSize: input.pageSize } : null;
}

export function validateTicketList(params: URLSearchParams): TicketListInput | null {
  const allowed = new Set(['search', 'status', 'priority', 'page', 'pageSize']);
  for (const key of params.keys()) if (!allowed.has(key) || params.getAll(key).length !== 1) return null;
  const search = params.get('search')?.trim() ?? null;
  if (search !== null && (search.length < 1 || search.length > 100 || /[\u0000-\u001f\u007f]/.test(search))) return null;
  const status = params.get('status');
  const priority = params.get('priority');
  if (status !== null && !TICKET_STATUSES.includes(status as TicketStatus)) return null;
  if (priority !== null && !TICKET_PRIORITIES.includes(priority as TicketPriority)) return null;
  const page = params.get('page') ?? '1';
  const pageSize = params.get('pageSize') ?? '20';
  if (!/^[1-9]\d*$/.test(page) || !/^[1-9]\d*$/.test(pageSize)) return null;
  const pageNumber = Number(page);
  const sizeNumber = Number(pageSize);
  if (!Number.isSafeInteger(pageNumber) || pageNumber > 10000 || !Number.isSafeInteger(sizeNumber) || sizeNumber > 100) return null;
  return { search, status: status as TicketStatus | null, priority: priority as TicketPriority | null,
    page: pageNumber, pageSize: sizeNumber };
}

// LIKE metacharacters are escaped so search is literal, not an unbounded wildcard expression.
export function searchPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}
