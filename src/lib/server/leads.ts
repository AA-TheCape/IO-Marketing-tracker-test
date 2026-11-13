import "server-only";

import type { Lead, LeadCount, LeadInput, LeadStatus } from "../contracts";
import { buildLeadListQuery, type LeadListQuery } from "../lead-discovery";
import { query } from "./db";

type LeadRow = {
  id: string;
  campaign_id: string;
  name: string;
  email: string;
  source: string;
  notes: string | null;
  status: LeadStatus;
};
const columns = "id, campaign_id, name, email, source, notes, status";

function lead(row: LeadRow): Lead {
  return {
    id: row.id, campaignId: row.campaign_id, name: row.name,
    email: row.email, source: row.source, notes: row.notes, status: row.status,
  };
}

/** Paginated search uses the baseline trigram, campaign/status and ordering indexes. */
export async function listLeads(options: LeadListQuery): Promise<Lead[]> {
  const { text, values } = buildLeadListQuery(options);
  const result = await query<LeadRow>(text, values);
  return result.rows.map(lead);
}

/** Read directly from leads; absent campaign/status groups are omitted. */
export async function leadCounts(): Promise<LeadCount[]> {
  const result = await query<{ campaign_id: string; status: LeadStatus; count: string }>(
    `SELECT campaign_id, status, count(*) AS count FROM leads
     GROUP BY campaign_id, status ORDER BY campaign_id, status`,
  );
  return result.rows.map((row) => {
    const count = Number(row.count); // PostgreSQL returns bigint aggregates as strings.
    if (!Number.isSafeInteger(count)) throw new Error("Lead count exceeds JSON safe integer range");
    return { campaignId: row.campaign_id, status: row.status, count };
  });
}

export async function getLead(id: string): Promise<Lead | null> {
  const result = await query<LeadRow>(`SELECT ${columns} FROM leads WHERE id = $1`, [id]);
  return result.rows[0] ? lead(result.rows[0]) : null;
}

/** PostgreSQL enforces campaign existence atomically even during concurrent deletes. */
export async function createLead(input: LeadInput): Promise<Lead> {
  const result = await query<LeadRow>(
    `INSERT INTO leads (campaign_id, name, email, source, notes, status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${columns}`,
    [input.campaignId, input.name, input.email, input.source, input.notes ?? null, input.status],
  );
  return lead(result.rows[0]);
}

export async function updateLead(id: string, input: Partial<LeadInput>): Promise<Lead | null> {
  // Presence flags preserve omitted fields while allowing explicit notes: null.
  const result = await query<LeadRow>(
    `UPDATE leads SET
       campaign_id = CASE WHEN $2::boolean THEN $3::uuid ELSE campaign_id END,
       name = CASE WHEN $4::boolean THEN $5::text ELSE name END,
       email = CASE WHEN $6::boolean THEN $7::text ELSE email END,
       source = CASE WHEN $8::boolean THEN $9::text ELSE source END,
       notes = CASE WHEN $10::boolean THEN $11::text ELSE notes END,
       status = CASE WHEN $12::boolean THEN $13::text ELSE status END,
       updated_at = now()
     WHERE id = $1 RETURNING ${columns}`,
    [id, Object.hasOwn(input, "campaignId"), input.campaignId ?? null,
      Object.hasOwn(input, "name"), input.name ?? null,
      Object.hasOwn(input, "email"), input.email ?? null,
      Object.hasOwn(input, "source"), input.source ?? null,
      Object.hasOwn(input, "notes"), input.notes ?? null,
      Object.hasOwn(input, "status"), input.status ?? null],
  );
  return result.rows[0] ? lead(result.rows[0]) : null;
}

export async function deleteLead(id: string): Promise<boolean> {
  const result = await query("DELETE FROM leads WHERE id = $1 RETURNING id", [id]);
  return (result.rowCount ?? 0) > 0;
}
