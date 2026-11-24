-- Canonical baseline. Applied by scripts/migrate.mjs in one transaction.
-- PostgreSQL 13+ provides gen_random_uuid(); pg_trgm supports substring search.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE administrators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- This release has exactly one provisionable administrator, not open registration.
  singleton boolean NOT NULL DEFAULT true CHECK (singleton),
  password_hash text NOT NULL CHECK (length(btrim(password_hash)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT administrators_singleton UNIQUE (singleton)
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  administrator_id uuid NOT NULL REFERENCES administrators(id) ON DELETE CASCADE,
  -- SHA-256 digest of an opaque random token; never store the cookie token itself.
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX sessions_administrator_id_idx ON sessions (administrator_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description text CHECK (description IS NULL OR length(description) <= 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaigns_name_idx ON campaigns (lower(name));

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  email text NOT NULL CHECK (
    length(email) BETWEEN 3 AND 320
    AND email = btrim(email)
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 200),
  notes text CHECK (notes IS NULL OR length(notes) <= 5000),
  status text NOT NULL DEFAULT 'New'
    CHECK (status IN ('New', 'Contacted', 'Qualified', 'Converted', 'Lost')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- List pagination and grouped campaign/status counts use these btree indexes.
CREATE INDEX leads_campaign_status_id_idx ON leads (campaign_id, status, id);
CREATE INDEX leads_status_id_idx ON leads (status, id);
CREATE INDEX leads_created_id_idx ON leads (created_at DESC, id DESC);
-- Search predicates using lower(field) LIKE '%term%' can use these trigram indexes.
CREATE INDEX leads_name_search_idx ON leads USING gin (lower(name) gin_trgm_ops);
CREATE INDEX leads_email_search_idx ON leads USING gin (lower(email) gin_trgm_ops);
CREATE INDEX leads_source_search_idx ON leads USING gin (lower(source) gin_trgm_ops);
