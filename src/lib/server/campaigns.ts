import "server-only";

import type { Campaign, CampaignInput } from "../contracts";
import { query } from "./db";

type CampaignRow = { id: string; name: string; description: string | null };
const columns = "id, name, description";

function campaign(row: CampaignRow): Campaign {
  return { id: row.id, name: row.name, description: row.description };
}

export async function listCampaigns(): Promise<Campaign[]> {
  const result = await query<CampaignRow>(`SELECT ${columns} FROM campaigns ORDER BY lower(name), id`);
  return result.rows.map(campaign);
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  const result = await query<CampaignRow>(`SELECT ${columns} FROM campaigns WHERE id = $1`, [id]);
  return result.rows[0] ? campaign(result.rows[0]) : null;
}

export async function createCampaign(input: CampaignInput): Promise<Campaign> {
  const result = await query<CampaignRow>(
    `INSERT INTO campaigns (name, description) VALUES ($1, $2) RETURNING ${columns}`,
    [input.name, input.description ?? null],
  );
  return campaign(result.rows[0]);
}

export async function updateCampaign(id: string, input: Partial<CampaignInput>): Promise<Campaign | null> {
  // Presence flags distinguish an omitted description from an explicit null.
  const result = await query<CampaignRow>(
    `UPDATE campaigns SET name = CASE WHEN $2::boolean THEN $3::text ELSE name END,
       description = CASE WHEN $4::boolean THEN $5::text ELSE description END,
       updated_at = now()
     WHERE id = $1 RETURNING ${columns}`,
    [id, Object.hasOwn(input, "name"), input.name ?? null,
      Object.hasOwn(input, "description"), input.description ?? null],
  );
  return result.rows[0] ? campaign(result.rows[0]) : null;
}

/** The leads FK uses ON DELETE RESTRICT. A concurrent insert can still cause 23503. */
export async function deleteCampaign(id: string): Promise<boolean> {
  const result = await query<CampaignRow>("DELETE FROM campaigns WHERE id = $1 RETURNING id", [id]);
  return (result.rowCount ?? 0) > 0;
}
