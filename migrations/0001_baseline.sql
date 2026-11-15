-- Canonical migration 0001. Later features append numbered migrations; never edit an applied file.
-- Customer ownership and customer authorship are intentionally absent in Feature 1.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE administrators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  password_hash text NOT NULL CHECK (length(password_hash) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX administrators_email_lower_unique ON administrators (lower(email));

CREATE TABLE administrator_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  administrator_id uuid NOT NULL REFERENCES administrators(id) ON DELETE RESTRICT,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CONSTRAINT administrator_sessions_expiration CHECK (expires_at > created_at)
);
CREATE INDEX administrator_sessions_active_by_administrator
  ON administrator_sessions (administrator_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 1 AND 200),
  customer_email text NOT NULL CHECK (length(btrim(customer_email)) BETWEEN 3 AND 320),
  customer_phone text CHECK (customer_phone IS NULL OR length(btrim(customer_phone)) BETWEEN 1 AND 50),
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 10000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
-- Partial indexes reflect ordinary reads (deleted tickets remain stored with their comments).
CREATE INDEX tickets_active_recent ON tickets (created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX tickets_active_filters ON tickets (status, priority, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE ticket_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE RESTRICT,
  administrator_id uuid NOT NULL REFERENCES administrators(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_comments_chronological ON ticket_comments (ticket_id, created_at ASC, id ASC);
-- Comment history is append-only; future migrations may add columns without modifying rows.
CREATE FUNCTION reject_comment_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ticket comments are immutable';
END;
$$;
CREATE TRIGGER ticket_comments_immutable BEFORE UPDATE OR DELETE ON ticket_comments
  FOR EACH ROW EXECUTE FUNCTION reject_comment_mutation();
-- Do not cascade ticket deletion or administrator deletion: comments and attribution are retained.
-- Feature 2 can add nullable customer_id on tickets and a nullable customer author on comments,
-- then relax administrator_id NOT NULL with an exactly-one-author check, without rewriting rows.
