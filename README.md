# Marketing Tracker

Single Next.js/TypeScript application foundation for manual campaign and lead tracking.

## Development

Use Node.js 22 or later. Run `npm ci` and `npm run dev`; `npm run typecheck` checks the TypeScript project. The shell does not require a database. The application API, authentication, persistence and record workflows are intentionally not implemented in this foundation.

Server-side database consumers should import `getDatabaseConfig` from `src/lib/server/config.ts` and supply `DATABASE_URL` (and optionally `DATABASE_CA_CERT`) through server-managed secrets. Do not expose these as `NEXT_PUBLIC_` variables or import the server module in client components. A TLS-verifying connection is the only supported configuration; use a private database endpoint and scoped account. `.env.example` shows variable names only; do not commit real secrets.

`src/lib/contracts.ts` defines UUID resource IDs, normalized campaign and lead records, five lead statuses, and a JSON response envelope (`{ data }` or `{ error: { code, message, fieldErrors? } }`). Future routes are reserved under `/api/auth`, `/api/campaigns`, `/api/leads`, and `/api/lead-counts`; they must validate untrusted input and use these response conventions.
