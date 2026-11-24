import 'server-only';

// A ticket can contain 10,770 UTF-16 code units across its text fields. Even if each
// is JSON-escaped as six ASCII bytes, plus field names and JSON syntax, it fits here.
// Cap streamed bodies as well as requests with Content-Length, before allocating JSON input.
const MAX_TICKET_BODY_BYTES = 128 * 1024;

export async function readTicketBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_TICKET_BODY_BYTES) throw new Error('Body too large');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_TICKET_BODY_BYTES) { await reader.cancel(); throw new Error('Body too large'); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

export function ticketResponse(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
