import { requireAdministrator, requireWriteOrigin } from '@/lib/server/auth';
import { validateCommentBody } from '@/lib/server/comment-validation';
import { createComment, listComments } from '@/lib/server/comments';
import { readTicketBody, ticketResponse } from '@/lib/server/ticket-request';
import { validTicketId } from '@/lib/server/ticket-validation';

type Context = { params: Promise<{ id: string }> };
const notFound = () => ticketResponse({ error: 'Ticket not found' }, 404);

export async function GET(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  const comments = await listComments(id);
  return comments === null ? notFound() : ticketResponse({ comments });
}

export async function POST(request: Request, context: Context) {
  const admin = await requireAdministrator(request);
  if (admin instanceof Response) return admin;
  const denied = requireWriteOrigin(request);
  if (denied) return denied;
  const { id } = await context.params;
  if (!validTicketId(id)) return ticketResponse({ error: 'Invalid ticket ID' }, 400);
  let input: unknown;
  try { input = await readTicketBody(request); }
  catch { return ticketResponse({ error: 'Invalid comment body' }, 400); }
  const body = validateCommentBody(input);
  if (body === null) return ticketResponse({ error: 'Invalid comment body' }, 400);
  const comment = await createComment(id, admin.id, body);
  return comment === null ? notFound() : ticketResponse({ comment }, 201);
}
