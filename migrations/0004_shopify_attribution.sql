-- Separate public submissions from administrator-managed campaign leads.
-- The intake service normalizes email to lower(btrim(email)); the database enforces
-- the same canonical representation. Time is assigned by PostgreSQL, not the client.
CREATE TABLE attribution_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (
    length(email) BETWEEN 3 AND 320
    AND email = lower(btrim(email))
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 200 AND source = btrim(source)),
  medium text NOT NULL CHECK (length(btrim(medium)) BETWEEN 1 AND 200 AND medium = btrim(medium)),
  campaign text NOT NULL CHECK (length(btrim(campaign)) BETWEEN 1 AND 200 AND campaign = btrim(campaign)),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
-- Match the latest eligible submission, including ties by ID; also list submissions
-- in stable reverse chronological order and group reported campaign dimensions.
CREATE INDEX attribution_leads_match_idx ON attribution_leads (email, submitted_at DESC, id DESC);
CREATE INDEX attribution_leads_recent_idx ON attribution_leads (submitted_at DESC, id DESC);
CREATE INDEX attribution_leads_campaign_idx ON attribution_leads (campaign, source, medium, id);

-- A single global minute bucket, not an untrusted client-IP key. Intake must use
-- INSERT ... ON CONFLICT DO UPDATE with a count < 60 guard, in the lead transaction.
-- Expired buckets may be deleted by the intake service; no historical lead is deleted.
CREATE TABLE attribution_submission_buckets (
  bucket_start timestamptz PRIMARY KEY CHECK (bucket_start = date_trunc('minute', bucket_start)),
  submission_count integer NOT NULL CHECK (submission_count BETWEEN 1 AND 60)
);

-- Only the first successful insert for each shop/order can determine attribution.
-- No order email, request body, money, payment or later lifecycle state is retained.
CREATE TABLE shopify_order_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_domain text NOT NULL CHECK (
    length(shop_domain) <= 255
    AND shop_domain = lower(shop_domain)
    AND shop_domain ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'
  ),
  shopify_order_id bigint NOT NULL CHECK (shopify_order_id > 0),
  order_created_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('matched', 'unattributed')),
  attribution_lead_id uuid REFERENCES attribution_leads(id) ON DELETE RESTRICT,
  CONSTRAINT shopify_order_receipts_outcome CHECK (
    (status = 'matched' AND attribution_lead_id IS NOT NULL)
    OR (status = 'unattributed' AND attribution_lead_id IS NULL)
  ),
  CONSTRAINT shopify_order_receipts_shop_order_unique UNIQUE (shop_domain, shopify_order_id)
);
CREATE INDEX shopify_order_receipts_recent_idx
  ON shopify_order_receipts (order_created_at DESC, id DESC);
CREATE INDEX shopify_order_receipts_matched_lead_idx
  ON shopify_order_receipts (attribution_lead_id) WHERE status = 'matched';

-- Keep decisions and captured submissions insert-only; rate buckets remain mutable
-- for atomic upserts and bounded cleanup. The application role needs INSERT/SELECT
-- on leads and receipts, and SELECT/INSERT/UPDATE/DELETE on buckets, not DDL.
CREATE FUNCTION reject_attribution_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'attribution submissions and order decisions are immutable';
END;
$$;
CREATE TRIGGER attribution_leads_immutable BEFORE UPDATE OR DELETE ON attribution_leads
  FOR EACH ROW EXECUTE FUNCTION reject_attribution_mutation();
CREATE TRIGGER shopify_order_receipts_immutable BEFORE UPDATE OR DELETE ON shopify_order_receipts
  FOR EACH ROW EXECUTE FUNCTION reject_attribution_mutation();
