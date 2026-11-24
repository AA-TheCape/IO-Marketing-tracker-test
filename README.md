# Marketing Tracker

Single-administrator Next.js application for manual campaign, lead, and ticket management. Campaigns and leads offer CRUD, search, filters, pagination, and grouped counts; tickets offer CRUD, search, filters, and attributed comments. No customer accounts, automated acquisition, or financial attribution.

## Setup and validation

Use Node.js 22+, `npm ci`, then `npm run release:validate` (typecheck, production build, schema/API and UI tests). A live PostgreSQL instance is not needed for these static/unit tests; migration and end-to-end checks require an operator-provided private database. `npm run dev` starts the local app; configure trusted HTTPS before using browser authentication.

Inject `DATABASE_URL`, `DATABASE_CA_CERT` (trusted PEM, literal `\n` accepted) and canonical HTTPS `APP_ORIGIN` via environment-managed secrets. Never expose credentials via `NEXT_PUBLIC_*`. Both the application pool and migration CLI verify TLS and reject URL TLS overrides. Use a separate privileged migration role via `MIGRATION_DATABASE_URL` and `MIGRATION_DATABASE_CA_CERT` for `npm run migrate`; never supply migration credentials to the runtime. The application role should have only needed table rights. See [.env.example](.env.example), [secure operation](docs/secure-operation.md), [recovery runbook](docs/recovery-runbook.md), and [ticket deployment and recovery](docs/deployment-and-recovery.md).

Migrations `0001_baseline.sql` (tickets, administrator, ticket sessions) and `0002_campaigns_and_leads.sql` (additive campaign/lead schema and their sessions) are applied transactionally with checked history. Do not modify applied SQL. The former campaign-only baseline is retained in `docs/legacy-campaign-baseline.sql` for audit; **do not apply it to an existing ticket database**. A database already provisioned with the legacy three-digit `001_baseline.sql` history requires an operator-reviewed data migration before running the new runner; it will fail closed rather than replay a conflicting baseline.

Set `ADMIN_EMAIL` to the sole administrator's email and pipe a password from an authorized secret source into `npm run bootstrap:admin` (or `npm run provision-admin` for the campaign password format). Neither command accepts a password in argv or allows a second administrator. Use only the application database credentials during provisioning. Rotate credentials through a separately authorized recovery procedure; there is no public registration or reset endpoint.

## Authentication and routes

Sign in at `/sign-in` with the administrator password. The campaign/lead API lives under `/api/auth`, `/api/campaigns`, `/api/leads`, and `/api/lead-counts`; the ticket API lives under `/api/admin` and `/api/tickets`. Both session contracts are retained for existing clients and both resolve to the same administrator row. Reads check live, unrevoked database sessions; writes require the exact HTTPS `APP_ORIGIN` in `Origin`, including sign-in and sign-out. Both cookies are Secure, HttpOnly, SameSite=Strict, host-only; either sign-out endpoint revokes and clears both cookies. For campaign/lead response shapes see `src/lib/contracts.ts`. The `/tickets`, `/campaigns`, and `/leads` screens link to each other.

Backups, retention, monitoring and restore tests described in the runbooks are proposed operator procedures, **not** configured or verified infrastructure.
