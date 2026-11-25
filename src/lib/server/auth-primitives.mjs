import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const params = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };
const keyLength = 64;
export const SESSION_COOKIE = '__Host-admin_session';
export const CUSTOMER_SESSION_COOKIE = '__Host-customer_session';
export const SESSION_DURATION_SECONDS = 12 * 60 * 60;

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 12 &&
    Buffer.byteLength(password, 'utf8') <= 1024;
}

export async function hashPassword(password) {
  if (!validPassword(password)) throw new Error('Password must be at least 12 characters and at most 1024 bytes');
  const salt = randomBytes(32);
  const key = await scrypt(password, salt, keyLength, params);
  return `scrypt:v1:${salt.toString('hex')}:${key.toString('hex')}`;
}

// Always run the KDF, even when the account does not exist. A malformed stored
// hash fails closed; provisioning uses the same versioned encoding.
export async function verifyPassword(password, storedHash) {
  const match = /^scrypt:v1:([0-9a-f]{64}):([0-9a-f]{128})$/.exec(storedHash ?? '');
  const salt = match ? Buffer.from(match[1], 'hex') : Buffer.alloc(32);
  const expected = match ? Buffer.from(match[2], 'hex') : Buffer.alloc(keyLength);
  const actual = await scrypt(typeof password === 'string' ? password : '', salt, keyLength, params);
  return Boolean(match && validPassword(password) && timingSafeEqual(expected, actual));
}

export function newSessionToken() {
  return randomBytes(32).toString('hex');
}

export function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function validSessionToken(token) {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
}

// Reject absent, malformed, opaque/null and cross-origin Origins. No Referer fallback.
export function isAllowedWriteOrigin(origin, appOrigin) {
  return typeof origin === 'string' && origin === appOrigin &&
    appOrigin.startsWith('https://');
}
