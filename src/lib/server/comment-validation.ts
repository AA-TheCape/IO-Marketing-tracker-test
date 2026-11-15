// Comments are plain text. Only a body is accepted; attribution comes from the session.
export function validateCommentBody(value: unknown): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 1 || !Object.hasOwn(data, 'body') || typeof data.body !== 'string') return null;
  const body = data.body.trim();
  if (body.length < 1 || body.length > 5000 || /\u0000/.test(body) || /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body)) return null;
  return body;
}
