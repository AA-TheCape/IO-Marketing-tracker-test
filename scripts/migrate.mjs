#!/usr/bin/env node
// Run from the repository root with a separate, privileged migration role.
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";

const directory = fileURLToPath(new URL("../migrations/", import.meta.url));
const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required");
const url = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(url.protocol)) {
  throw new Error("MIGRATION_DATABASE_URL must be a PostgreSQL URL");
}
if ([...url.searchParams.keys()].some((key) => key.toLowerCase().startsWith("ssl"))) {
  throw new Error("Configure migration TLS via MIGRATION_DATABASE_CA_CERT, not URL parameters");
}
const client = new pg.Client({
  connectionString,
  ssl: {
    rejectUnauthorized: true,
    ...(process.env.MIGRATION_DATABASE_CA_CERT ? { ca: process.env.MIGRATION_DATABASE_CA_CERT } : {}),
  },
  connectionTimeoutMillis: 5_000,
});

async function migrate() {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  if (files.length === 0 || files.some((file) => !/^\d{3}_[a-z0-9_]+\.sql$/.test(file))) {
    throw new Error("Expected numbered migration files (e.g. 001_baseline.sql)");
  }
  const numbers = files.map((file) => file.slice(0, 3));
  if (new Set(numbers).size !== numbers.length || numbers.some((number, i) => Number(number) !== i + 1)) {
    throw new Error("Migration numbers must be consecutive, unique, and start at 001");
  }

  await client.connect();
  try {
    await client.query("BEGIN");
    // Serialize concurrent deploys in this database, including initial history creation.
    await client.query("SELECT pg_advisory_xact_lock(513902, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT version, checksum FROM schema_migrations ORDER BY version");
    const applied = new Map(rows.map(({ version, checksum }) => [version, checksum]));
    for (const [index, version] of [...applied.keys()].entries()) {
      if (files[index] !== version) {
        throw new Error(`Migration history is not a prefix of repository migrations: ${version}`);
      }
    }

    const pending = [];
    for (const file of files) {
      const sql = await readFile(path.join(directory, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (applied.has(file)) {
        if (applied.get(file) !== checksum) throw new Error(`Applied migration modified: ${file}`);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [file, checksum]);
      pending.push(file);
    }
    await client.query("COMMIT");
    for (const file of pending) console.info(`Applied ${file}`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

migrate().catch((error) => {
  console.error("Migration failed; no partial migration was committed:", error);
  process.exitCode = 1;
});
