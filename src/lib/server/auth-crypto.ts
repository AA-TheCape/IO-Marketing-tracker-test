import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { verifyPassword as verifyTicketPassword } from "./auth-primitives.mjs";
const PARAMETERS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 } as const;
// Fixed, well-formed dummy verifier prevents a nonexistent account from skipping KDF work.
const DUMMY_HASH = `scrypt$16384$8$1$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(32).toString("base64url")}`;

export async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (storedHash?.startsWith("scrypt:v1:")) return verifyTicketPassword(password, storedHash);
  const hash = storedHash ?? DUMMY_HASH;
  const parts = hash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "16384" || parts[2] !== "8" || parts[3] !== "1" ||
      !/^[A-Za-z0-9_-]{22}$/.test(parts[4]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[5])) {
    return false;
  }
  const salt = Buffer.from(parts[4], "base64url");
  const expected = Buffer.from(parts[5], "base64url");
  if (salt.length !== 16 || expected.length !== 32) return false;
  const actual = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, PARAMETERS, (error, derived) => error ? reject(error) : resolve(derived));
  });
  return timingSafeEqual(actual, expected) && storedHash !== null;
}

export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sessionTokenHash(token: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").length !== 32) return null;
  return createHash("sha256").update(token, "ascii").digest();
}
