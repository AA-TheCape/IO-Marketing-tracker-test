#!/usr/bin/env node
// One-time operator command. Pipe the password through stdin from a secret manager;
// never put it in argv, shell history, a tracked file, or a logged environment value.
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";

const scrypt = promisify(scryptCallback);

async function main() {
  if (process.stdin.isTTY) throw new Error("Supply the password on stdin, not an interactive echoed prompt");
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 1026) throw new Error("Password input too large");
    chunks.push(chunk);
  }
  const input = Buffer.concat(chunks);
  // Accept a single trailing newline from a secret-delivery tool, not embedded newlines.
  const password = input.toString("utf8").replace(/\r?\n$/, "");
  input.fill(0);
  if (Buffer.byteLength(password) < 12 || Buffer.byteLength(password) > 1024 || /[\r\n\0]/.test(password)) {
    throw new Error("Password must be 12–1024 UTF-8 bytes with no newline or NUL");
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const url = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      [...url.searchParams.keys()].some((key) => key.toLowerCase().startsWith("ssl"))) {
    throw new Error("Use a PostgreSQL URL with TLS configured via DATABASE_CA_CERT");
  }
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  const hash = `scrypt$16384$8$1$${salt.toString("base64url")}$${key.toString("base64url")}`;
  key.fill(0);
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT } : {}) },
    connectionTimeoutMillis: 5_000,
  });
  try {
    await client.connect();
    // The singleton UNIQUE constraint arbitrates concurrent provisioning attempts.
    const result = await client.query(
      "INSERT INTO administrators (password_hash) VALUES ($1) ON CONFLICT (singleton) DO NOTHING RETURNING id", [hash]);
    if (result.rowCount !== 1) throw new Error("An administrator already exists; provisioning refused");
    console.info("First administrator provisioned");
  } finally {
    await client.end();
  }
}

main().catch(() => {
  // Database errors may contain connection details; do not print them or any credentials.
  console.error("Administrator provisioning failed (check input, connectivity, and existing administrator)");
  process.exitCode = 1;
});
