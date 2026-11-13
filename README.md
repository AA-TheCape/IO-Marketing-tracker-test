# Marketing Tracker

Single Next.js/TypeScript application foundation for manual campaign and lead tracking.

## Development

Use Node.js 22 or later. Run `npm ci` and `npm run dev`; `npm run typecheck` checks the TypeScript project. The shell does not require a database. The database schema and connection layer are provided; application API, authentication, and record workflows are not implemented here.

Server-side database consumers should import `getDatabaseConfig` from `src/lib/server/config.ts` and supply `DATABASE_URL` (and optionally `DATABASE_CA_CERT`) through server-managed secrets. Do not expose these as `NEXT_PUBLIC_` variables or import the server module in client components. A TLS-verifying connection is the only supported configuration; use a private database endpoint and scoped account. `.env.example` shows variable names only; do not commit real secrets.

Run `npm run migrate` with a secret-managed `MIGRATION_DATABASE_URL` (and optionally `MIGRATION_DATABASE_CA_CERT`) using a separate migration role with schema/extension creation privileges. The web service must use a restricted application role via `DATABASE_URL`, never the migration credential. PostgreSQL 13+ and `pg_trgm` are required. See `docs/schema-review.md` for migration ordering, rollback behavior, schema constraints, indexes and privilege boundaries. The migration runner does not provision a database or credentials.

`src/lib/contracts.ts` defines UUID resource IDs, normalized campaign and lead records, five lead statuses, and a JSON response envelope (`{ data }` or `{ error: { code, message, fieldErrors? } }`). Future routes are reserved under `/api/auth`, `/api/campaigns`, `/api/leads`, and `/api/lead-counts`; they must validate untrusted input and use these response conventions.
