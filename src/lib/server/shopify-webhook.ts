import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeAttributionEmail } from '../attribution-lead-validation';

// Pure Node helpers kept separate from the route so they can be tested without a database.
export const SHOPIFY_MAX_BODY_BYTES = 256 * 1024;
const SHOP_DOMAIN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.myshopify\.com$/;
const MAX_ORDER_ID = BigInt('9223372036854775807'); // PostgreSQL positive bigint

export function validShopDomain(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && SHOP_DOMAIN.test(value);
}

/** Count streamed bytes, including when Content-Length is missing or dishonest. */
export async function readShopifyBody(request: Request): Promise<Buffer | null> {
  const length = request.headers.get('content-length');
  if (length && /^\d+$/.test(length) && BigInt(length) > BigInt(SHOPIFY_MAX_BODY_BYTES)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SHOPIFY_MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
    return Buffer.concat(parts, size);
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }
}

/** Verify the encoded digest, not decoded/re-serialized JSON. Reject ambiguous base64. */
export function verifyShopifyHmac(body: Buffer, header: string | null, secret: string): boolean {
  if (!header || !/^[A-Za-z0-9+/]{43}=$/.test(header)) return false;
  const supplied = Buffer.from(header, 'base64');
  if (supplied.length !== 32 || supplied.toString('base64') !== header) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(supplied, expected);
}

export type ShopifyOrderFields = Readonly<{ orderId: string; orderCreatedAt: string; email: string | null }>;

function orderId(value: unknown): string | null {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,18}$/.test(id)) return null;
  return BigInt(id) <= MAX_ORDER_ID ? id : null;
}

function creationTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  if (+year < 1000 || +month < 1 || +month > 12 || +day < 1 || +day > 31 ||
      +hour > 23 || +minute > 59 || +second > 59) return null;
  let offset = 0;
  if (zone !== 'Z') {
    const hours = +zone.slice(1, 3);
    const minutes = +zone.slice(4, 6);
    if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0)) return null;
    offset = (zone[0] === '+' ? 1 : -1) * (hours * 60 + minutes);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  // Reject dates silently rolled over by Date.parse (e.g. February 30).
  const wall = new Date(date.getTime() + offset * 60_000);
  if (wall.getUTCFullYear() !== +year || wall.getUTCMonth() + 1 !== +month ||
      wall.getUTCDate() !== +day || wall.getUTCHours() !== +hour ||
      wall.getUTCMinutes() !== +minute || wall.getUTCSeconds() !== +second) return null;
  // Expanded ISO years (e.g. +010000) cannot be sliced into the fixed-width UTC
  // timestamp below. Reject resolved instants beyond that supported format.
  if (date.getUTCFullYear() > 9999) return null;
  // Date validates the calendar and resolves the zone, but drops sub-millisecond digits.
  // Carry the original fraction as an exact UTC timestamptz string for PostgreSQL.
  return `${date.toISOString().slice(0, 19)}.${(fraction ?? '').padEnd(6, '0')}Z`;
}

export function parseShopifyOrder(value: unknown): ShopifyOrderFields | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const order = value as Record<string, unknown>;
  const id = orderId(order.id);
  const createdAt = creationTime(order.created_at);
  if (!id || !createdAt) return null;
  return { orderId: id, orderCreatedAt: createdAt, email: normalizeAttributionEmail(order.email) };
}
