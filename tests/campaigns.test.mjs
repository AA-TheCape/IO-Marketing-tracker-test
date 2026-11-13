import assert from "node:assert/strict";
import { test } from "node:test";
import { isUUID, validateCampaign, isCampaignLeadsConflict } from "../src/lib/campaign-validation.ts";

test("campaign identifiers are UUIDs, not arbitrary SQL or malformed uuid strings", () => {
  assert.equal(isUUID("a66f63e1-1149-4ad2-b890-e1a82f8fb001"), true);
  for (const id of ["", "1", "not-a-uuid", "a66f63e111494ad2b890e1a82f8fb001", "' OR TRUE --"]) {
    assert.equal(isUUID(id), false);
  }
});

test("create validates required name and optional nullable description against schema limits", () => {
  assert.deepEqual(validateCampaign({ name: "  Spring  " }), { ok: true, value: { name: "Spring" } });
  assert.deepEqual(validateCampaign({ name: "A", description: null }),
    { ok: true, value: { name: "A", description: null } });
  assert.equal(validateCampaign({ name: "x".repeat(200), description: "x".repeat(5000) }).ok, true);
  for (const body of [null, [], {}, { name: "  " }, { name: 1 }, { name: "x".repeat(201) },
    { name: "A", description: 2 }, { name: "A", description: "x".repeat(5001) },
    { name: "A", extra: true }]) {
    assert.equal(validateCampaign(body).ok, false);
  }
});

test("patch only accepts known provided fields, including explicit description null", () => {
  assert.deepEqual(validateCampaign({ description: null }, true),
    { ok: true, value: { description: null } });
  assert.deepEqual(validateCampaign({ name: " Updated " }, true),
    { ok: true, value: { name: "Updated" } });
  for (const body of [{}, { description: false }, { name: null }, { unknown: "x" }]) {
    assert.equal(validateCampaign(body, true).ok, false);
  }
});

test("only the restrictive leads FK becomes a deletion conflict", () => {
  assert.equal(isCampaignLeadsConflict({ code: "23503", constraint: "leads_campaign_id_fkey" }), true);
  for (const error of [null, new Error("broken"), { code: "23503" },
    { code: "23503", constraint: "another_fkey" }, { code: "23505", constraint: "leads_campaign_id_fkey" }]) {
    assert.equal(isCampaignLeadsConflict(error), false);
  }
});
