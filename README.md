# Marketing Tracker

Next.js App Router / TypeScript foundation for the administrator ticket workspace. This scaffold contains no database schema, authentication, ticket APIs, or protected pages yet; do **not** deploy it as a working ticket service until those components and server-side authorization are implemented.

## Local setup

1. Install Node.js 20.9+ and npm, then run `npm ci`.
2. Copy `.env.example` to `.env.local` and replace all placeholders locally. Do not commit `.env.local`, passwords, PEM files, or production connection strings. Inject production settings through a secret manager, not a committed file or `NEXT_PUBLIC_*` variables.
3. Supply `DATABASE_URL` for a **private**, network-restricted PostgreSQL endpoint with a least-privilege application account. Percent-encode password characters reserved in URLs. Supply `DATABASE_CA_CERT` as the trusted PostgreSQL server CA in PEM form (a multiline env value or literal `\n` line breaks). Never use `sslmode=disable`, an unverified certificate, or a public database endpoint. The subsequent database module must use a pooled connection with explicit `ssl: { ca: databaseCaCert, rejectUnauthorized: true }` and must verify the database hostname/certificate; do not put `ssl*` options in the connection URL, since node-postgres may override TLS settings from URL parameters.
4. Set `APP_ORIGIN` to the exact external HTTPS origin (scheme, host and optional port, no path or trailing slash), e.g. `https://localhost:3000` for local development. Configure trusted local HTTPS (such as `npm run dev -- --experimental-https` with a local development certificate) or an HTTPS reverse proxy. Do not weaken the production HTTPS requirement for local settings.
5. Run `npm run dev` (with HTTPS configured as above). Use `npm run typecheck` to check TypeScript and `npm run build` for a production build. Run `npm start` only behind an HTTPS-terminating proxy in production.

`src/lib/server/config.ts` is the only current environment access point. It is server-only, validates required settings when called, and never exports secrets to browser code. Future server routes must use it (and must implement authentication and Origin protection before any write endpoints are exposed). The empty root page is a placeholder, not an administrator dashboard.
