import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { isMissingLeadCampaign, LEAD_JSON_MAX_BYTES, leadPage, validateLead } from "../src/lib/lead-validation.ts";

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

test("email validation rejects trailing line breaks on both create and patch", () => {
  for (const suffix of ["\n", "\r", "\r\n", "\u2028", "\u2029"]) {
    const email = `person@example.com${suffix}`;
    for (const [body, partial] of [[{ ...required, email }, false], [{ email }, true]]) {
      const result = partial ? validateLead(body, true) : validateLead(body);
      assert.equal(result.ok, false, JSON.stringify({ email, partial }));
      if (!result.ok) assert.deepEqual(result.fieldErrors, {
        email: ["Must be a valid email address of at most 320 characters without whitespace"],
      });
    }
  }
});

test("create and patch reject NUL in every lead free-text field", () => {
  for (const [field, text] of [
    ["name", "A\0 Person"], ["email", "person@example.com\0"],
    ["source", "Referral\0"], ["notes", "some\0notes"],
  ]) {
    for (const partial of [false, true]) {
      const body = partial ? { [field]: text } : { ...required, [field]: text };
      const result = partial ? validateLead(body, true) : validateLead(body);
      assert.deepEqual(result, { ok: false, fieldErrors: { [field]: ["Must not contain NUL"] } });
    }
  }
  // Enumerated/UUID string fields already reject NUL through their format checks.
  for (const [field, text, message] of [
    ["campaignId", `${campaignId}\0`, "Must be a campaign UUID"],
    ["status", "New\0", "Must be New, Contacted, Qualified, Converted, or Lost"],
  ]) {
    for (const partial of [false, true]) {
      const body = partial ? { [field]: text } : { ...required, [field]: text };
      const result = partial ? validateLead(body, true) : validateLead(body);
      assert.deepEqual(result, { ok: false, fieldErrors: { [field]: [message] } });
    }
  }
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

test("lead write body bound accepts maximum valid Unicode fields on create and patch", () => {
  const maximal = { ...required, name: "😀".repeat(200), source: "😀".repeat(200),
    email: "😀".repeat(316) + "@x.y", notes: "😀".repeat(5000) };
  // Worst-case JSON encoding: each astral code point as a surrogate pair (12 bytes).
  const json = JSON.stringify(maximal).replaceAll("😀", "\\ud83d\\ude00");
  assert.equal(validateLead(JSON.parse(json)).ok, true);
  assert.ok(Buffer.byteLength(json, "utf8") > 8192);
  assert.ok(Buffer.byteLength(json, "utf8") <= LEAD_JSON_MAX_BYTES);
  for (const route of ["../src/app/api/leads/route.ts", "../src/app/api/leads/[id]/route.ts"]) {
    const source = readFileSync(new URL(route, import.meta.url), "utf8");
    assert.match(source, /readJsonBody\(request, LEAD_JSON_MAX_BYTES\)/);
  }
  const parser = readFileSync(new URL("../src/lib/server/campaign-http.ts", import.meta.url), "utf8");
  assert.match(parser, /if \(size > maxBytes\)/);
});

test("pagination rejects invalid and oversized offsets", () => {
  assert.equal(leadPage(null), 1);
  assert.equal(leadPage("10000"), 10000);
  for (const value of ["", "0", "-1", "1.2", "01", "10001", "Infinity", "999999999999999999999"]) {
    assert.equal(leadPage(value), null);
  }
});
