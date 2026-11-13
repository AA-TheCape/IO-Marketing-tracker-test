import assert from "node:assert/strict";
import { test } from "node:test";
import { scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { canonicalOrigin, sameWriteOrigin } from "../src/lib/server/origin.ts";
import { newSessionToken, sessionTokenHash, verifyPassword } from "../src/lib/server/auth-crypto.ts";

const scrypt = promisify(scryptCallback);

test("write origin fails closed, including missing, null, sibling, and multiple origins", () => {
  assert.equal(canonicalOrigin("https://tracker.example"), "https://tracker.example");
  for (const origin of [null, "null", "http://tracker.example", "https://evil.example",
    "https://tracker.example.evil", "https://tracker.example, https://evil.example",
    "https://tracker.example/", "https://tracker.example:444"]) {
    assert.equal(sameWriteOrigin(origin, "https://tracker.example"), false);
  }
  assert.equal(sameWriteOrigin("https://tracker.example", "https://tracker.example"), true);
  for (const config of [undefined, "", "http://tracker.example", "https://tracker.example/path",
    "https://user:secret@tracker.example", "https://tracker.example/"]) {
    assert.throws(() => canonicalOrigin(config));
  }
});

test("sessions use unpredictable opaque tokens and SHA-256 token hashes", () => {
  const token = newSessionToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(sessionTokenHash(token)?.length, 32);
  assert.notDeepEqual(sessionTokenHash(token), sessionTokenHash(newSessionToken()));
  for (const malformed of ["", "abc", `${token}=`, "!".repeat(43)]) {
    assert.equal(sessionTokenHash(malformed), null);
  }
});

test("password verifier matches provisioner format and rejects incorrect/absent password", async () => {
  const salt = Buffer.alloc(16, 7);
  const key = await scrypt("correct horse battery staple", salt, 32,
    { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  const hash = `scrypt$16384$8$1$${salt.toString("base64url")}$${key.toString("base64url")}`;
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("incorrect", hash), false);
  assert.equal(await verifyPassword("incorrect", null), false);
  assert.equal(await verifyPassword("incorrect", "malformed"), false);
});
