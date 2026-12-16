import 'server-only';

import { withTransaction } from './db';
import type { AttributionLeadInput } from '../attribution-lead-validation';

/** Admission and lead insertion commit together; a rejected or failed insert consumes no slot. */
export async function admitAttributionLead(lead: AttributionLeadInput): Promise<boolean> {
  return withTransaction(async (client) => {
    // Prune at most 32 expired rows per request, including requests hitting the cap.
    // SKIP LOCKED avoids serializing unrelated cleanup against in-flight submissions.
    await client.query(`DELETE FROM attribution_submission_buckets
      WHERE bucket_start IN (
        SELECT bucket_start FROM attribution_submission_buckets
        WHERE bucket_start < date_trunc('minute', now())
        ORDER BY bucket_start LIMIT 32 FOR UPDATE SKIP LOCKED
      )`);
    // The PK conflict locks the bucket row. The WHERE clause makes the increment
    // conditional even across multiple application instances; no read-then-write race.
    const admitted = await client.query(`INSERT INTO attribution_submission_buckets (bucket_start, submission_count)
      VALUES (date_trunc('minute', now()), 1)
      ON CONFLICT (bucket_start) DO UPDATE
        SET submission_count = attribution_submission_buckets.submission_count + 1
        WHERE attribution_submission_buckets.submission_count < 60
      RETURNING submission_count`);
    if (admitted.rowCount !== 1) return false;
    // Default submitted_at and id are assigned by PostgreSQL. Never return either.
    await client.query(`INSERT INTO attribution_leads (email, source, medium, campaign)
      VALUES ($1, $2, $3, $4)`, [lead.email, lead.source, lead.medium, lead.campaign]);
    return true;
  });
}
