import assert from "node:assert/strict";
import { test } from "node:test";
import { isMissingLeadCampaign, leadPage, validateLead } from "../src/lib/lead-validation.ts";

const campaignId = "a66f63e1-1149-4ad2-b890-e1a82f8fb001";
const required = { campaignId, name: "A Person", email: "person@example.com", source: "Referral", status: "New" };

test("create requires all contact fields, existing-format campaign reference, and a permitted status", () => {
  assert.deepEqual(validateLead(required), { ok: true, value: required });
  for (const status of ["New", "Contacted", "Qualified", "Converted", "Lost"]) {
    assert.equal(validateLead({ ...required, status }).ok, true);
  }
  for (const field of ["campaignId", "name", "email", "source", "status"]) {
    const input = { ...required };
    delete input[field];
    assert.equal(validateLead(input).ok, false, field);
  }
  for (const change of [
    { campaignId: "bad" }, { campaignId: null }, { name: "  " }, { name: "x".repeat(201) },
    { email: " person@example.com" }, { email: "not-an-email" }, { email: "p@x." },
    { email: "p@x.\ncom" }, { email: "p@x." + "a".repeat(320) },
    { source: "" }, { source: "x".repeat(201) }, { status: "Won" }, { status: null },
    { notes: 42 }, { notes: "x".repeat(5001) }, { extra: true },
  ]) {
    assert.equal(validateLead({ ...required, ...change }).ok, false, JSON.stringify(change));
  }
  assert.equal(validateLead(null).ok, false);
  assert.equal(validateLead([]).ok, false);
});

test("patch supports campaign reassignment and nullable notes but rejects empty or invalid edits", () => {
  assert.deepEqual(validateLead({ campaignId, notes: null, status: "Converted" }, true),
    { ok: true, value: { campaignId, notes: null, status: "Converted" } });
  assert.deepEqual(validateLead({ name: "  Pat  ", source: "  Event  " }, true),
    { ok: true, value: { name: "Pat", source: "Event" } });
  for (const change of [{}, { notes: undefined }, { campaignId: "missing" },
    { email: "bad" }, { status: "converted" }, { name: null }, { id: campaignId }]) {
    assert.equal(validateLead(change, true).ok, false);
  }
});

test("only the lead campaign FK maps to missing campaign", () => {
  assert.equal(isMissingLeadCampaign({ code: "23503", constraint: "leads_campaign_id_fkey" }), true);
  for (const error of [null, new Error("DB unavailable"), { code: "23503" },
    { code: "23503", constraint: "other_fkey" }, { code: "23505", constraint: "leads_campaign_id_fkey" }]) {
    assert.equal(isMissingLeadCampaign(error), false);
  }
});

test("pagination rejects invalid and oversized offsets", () => {
  assert.equal(leadPage(null), 1);
  assert.equal(leadPage("10000"), 10000);
  for (const value of ["", "0", "-1", "1.2", "01", "10001", "Infinity", "999999999999999999999"]) {
    assert.equal(leadPage(value), null);
  }
});
