-- Add provisioned customer identities without rewriting existing tickets or comments.
CREATE TABLE customer_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  password_hash text NOT NULL CHECK (length(password_hash) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customer_accounts_email_lower_unique ON customer_accounts (lower(email));

CREATE TABLE customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE RESTRICT,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CONSTRAINT customer_sessions_expiration CHECK (expires_at > created_at)
);
CREATE INDEX customer_sessions_active_by_customer
  ON customer_sessions (customer_id, expires_at) WHERE revoked_at IS NULL;

-- Old tickets remain unlinked. Contact email is never an ownership reference.
ALTER TABLE tickets ADD COLUMN customer_id uuid REFERENCES customer_accounts(id) ON DELETE RESTRICT;
CREATE INDEX tickets_active_by_customer
  ON tickets (customer_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND customer_id IS NOT NULL;

-- Existing administrator comments retain their author; future comments have exactly one author.
-- DDL does not UPDATE comment rows, so the append-only trigger remains in force.
ALTER TABLE ticket_comments ADD COLUMN customer_author_id uuid REFERENCES customer_accounts(id) ON DELETE RESTRICT;
ALTER TABLE ticket_comments ALTER COLUMN administrator_id DROP NOT NULL;
ALTER TABLE ticket_comments ADD CONSTRAINT ticket_comments_exactly_one_author
  CHECK ((administrator_id IS NULL) <> (customer_author_id IS NULL));
CREATE INDEX ticket_comments_by_customer_author ON ticket_comments (customer_author_id)
  WHERE customer_author_id IS NOT NULL;
