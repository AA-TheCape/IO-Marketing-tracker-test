// JSON.stringify can expand each accepted UTF-8 password byte to six ASCII
// bytes (e.g. U+0001 -> "\\u0001"). The 320-character email can expand by
// the same factor. 8192 covers both fields plus the browser's JSON framing.
export const MAX_SIGN_IN_BODY_BYTES = 8192;

export async function readSignInBody(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_SIGN_IN_BODY_BYTES) {
    throw new Error('Body too large');
  }
  // Also bound chunked requests without Content-Length before JSON parsing.
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_SIGN_IN_BODY_BYTES) { await reader.cancel(); throw new Error('Body too large'); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
