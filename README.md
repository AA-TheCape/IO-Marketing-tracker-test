# Marketing Tracker

Single Next.js/TypeScript application foundation for manual campaign and lead tracking.

For operator setup, role separation, TLS, secrets and deployment requirements, see [secure operation](docs/secure-operation.md). For the **proposed, unconfigured** backup policy and authorized restore-test procedure, see [recovery runbook](docs/recovery-runbook.md). Neither guide represents performed deployment or recovery work.

## Development

Use Node.js 22 or later. Run `npm ci` and `npm run dev`; `npm run typecheck` checks the TypeScript project. The shell does not require a database. The database schema, connection layer, and administrator authentication API are provided; campaign and lead workflows are separate work items.

Server-side database consumers should import `getDatabaseConfig` from `src/lib/server/config.ts` and supply `DATABASE_URL` (and optionally `DATABASE_CA_CERT`) through server-managed secrets. Do not expose these as `NEXT_PUBLIC_` variables or import the server module in client components. A TLS-verifying connection is the only supported configuration; use a private database endpoint and scoped account. `.env.example` shows variable names only; do not commit real secrets.

Run `npm run migrate` with a secret-managed `MIGRATION_DATABASE_URL` (and optionally `MIGRATION_DATABASE_CA_CERT`) using a separate migration role with schema/extension creation privileges. The web service must use a restricted application role via `DATABASE_URL`, never the migration credential. PostgreSQL 13+ and `pg_trgm` are required. See `docs/schema-review.md` for migration ordering, rollback behavior, schema constraints, indexes and privilege boundaries. The migration runner does not provision a database or credentials.

`src/lib/contracts.ts` defines UUID resource IDs, normalized campaign and lead records, five lead statuses, and a JSON response envelope (`{ data }` or `{ error: { code, message, fieldErrors? } }`). Authentication routes are `POST /api/auth/login` (JSON `{ "password": "..." }`), `POST /api/auth/logout`, and `GET /api/auth/session`. Responses follow the shared envelope. Other routes under `/api/campaigns`, `/api/leads`, and `/api/lead-counts` must validate untrusted input and use the same conventions.

## Administrator authentication

Set `APP_ORIGIN` to the exact canonical **HTTPS origin** serving the app (no trailing slash), through server-managed configuration. Missing or mismatched `Origin` on *every write*, including login/logout, is rejected; the server never trusts `Host` or proxy forwarding headers to establish it. Terminate HTTPS securely and do not expose the app over HTTP. Authentication uses a `Secure`, `HttpOnly`, `SameSite=Strict`, host-only `__Host-` cookie with an eight-hour lifetime. Session tokens are random; only SHA-256 digests are persisted. Logout revokes the session in PostgreSQL; expiry is checked on every guarded request. No public registration or password-reset endpoint exists.

After migrating, deliver the first administrator's password (12–1024 UTF-8 bytes, no newline) on **stdin** to `npm run provision-admin` using an authorized secret delivery mechanism. Never pass the password in argv or commit it to a file; do not run this command with an echoed interactive terminal. It uses the restricted `DATABASE_URL`, inserts only if no administrator exists, and refuses replacement. Ensure the application role can insert administrators and sessions and read the required columns; do not grant it schema privileges. To rotate credentials or recover access, use a separately reviewed, authorized operator procedure, not public registration.

API authors must call `guardRead(request)` on protected GETs and `guardWrite(request)` on every protected POST/PATCH/DELETE (and PUT if introduced), returning `guard.response` when `!guard.ok`. Login and logout call `checkWriteOrigin` before any other work. A valid cookie without a live, unrevoked database session does not authorize a request. `npm run test:auth` contains focused origin, token, and password-format tests.
