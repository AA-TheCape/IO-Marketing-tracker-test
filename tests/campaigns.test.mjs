import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { CAMPAIGN_JSON_MAX_BYTES, isUUID, validateCampaign, isCampaignLeadsConflict } from "../src/lib/campaign-validation.ts";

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

test("raw whitespace-padded names have a finite bound for create and patch", () => {
  const name = "\u2000".repeat(199) + "A";
  const description = "é".repeat(5000);
  for (const partial of [false, true]) {
    assert.deepEqual(validateCampaign({ name }, partial), { ok: true, value: { name: "A" } });
    const escaped = JSON.stringify({ name, description }).replaceAll("\u2000", "\\u2000").replaceAll("é", "\\u00e9");
    assert.equal(validateCampaign(JSON.parse(escaped), partial).ok, true);
    assert.ok(Buffer.byteLength(escaped, "utf8") <= CAMPAIGN_JSON_MAX_BYTES);
    for (const tooLong of [" ".repeat(200) + "A", "A" + " ".repeat(200), " ".repeat(65536) + "A"]) {
      assert.deepEqual(validateCampaign({ name: tooLong }, partial),
        { ok: false, fieldErrors: { name: ["Name must be 1 to 200 characters"] } });
    }
  }
});

test("create and patch body caps include maximum multibyte and escaped Unicode fields", () => {
  const name = "é".repeat(200);
  const description = "é".repeat(5000);
  for (const body of [{ name, description }, { description }]) {
    const json = JSON.stringify(body);
    const escaped = json.replaceAll("é", "\\u00e9");
    assert.equal(Object.hasOwn(body, "name") ? validateCampaign(body).ok : validateCampaign(body, true).ok, true);
    assert.ok(Buffer.byteLength(json, "utf8") > 8192);
    assert.equal(validateCampaign(JSON.parse(escaped), !Object.hasOwn(body, "name")).ok, true);
    assert.ok(Buffer.byteLength(escaped, "utf8") <= CAMPAIGN_JSON_MAX_BYTES);
  }
  // Control characters can also require six-byte escapes per UTF-16 unit.
  const controls = JSON.stringify({ name: "A", description: "\u0001".repeat(5000) });
  assert.equal(validateCampaign(JSON.parse(controls)).ok, true);
  assert.ok(Buffer.byteLength(controls, "utf8") <= CAMPAIGN_JSON_MAX_BYTES);
  assert.ok(Number.isFinite(CAMPAIGN_JSON_MAX_BYTES));
  assert.ok(CAMPAIGN_JSON_MAX_BYTES < 1024 * 1024);
  for (const route of ["../src/app/api/campaigns/route.ts", "../src/app/api/campaigns/[id]/route.ts"]) {
    const source = readFileSync(new URL(route, import.meta.url), "utf8");
    assert.match(source, /campaignBody\(request, CAMPAIGN_JSON_MAX_BYTES\)/);
  }
  const parser = readFileSync(new URL("../src/lib/server/campaign-http.ts", import.meta.url), "utf8");
  assert.match(parser, /if \(size > maxBytes\)/);
  const schema = readFileSync(new URL("../migrations/0002_campaigns_and_leads.sql", import.meta.url), "utf8");
  assert.match(schema, /length\(description\) <= 5000/);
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

test("create and patch reject NUL in campaign text with field errors", () => {
  for (const [field, text, message] of [
    ["name", "Spring\0", "Name must not contain NUL"],
    ["description", "A\0description", "Description must not contain NUL"],
  ]) {
    for (const partial of [false, true]) {
      const body = partial ? { [field]: text } : { name: "Spring", [field]: text };
      const result = partial ? validateCampaign(body, true) : validateCampaign(body);
      assert.deepEqual(result, { ok: false, fieldErrors: { [field]: [message] } });
    }
  }
});

test("only the restrictive leads FK becomes a deletion conflict", () => {
  assert.equal(isCampaignLeadsConflict({ code: "23503", constraint: "leads_campaign_id_fkey" }), true);
  for (const error of [null, new Error("broken"), { code: "23503" },
    { code: "23503", constraint: "another_fkey" }, { code: "23505", constraint: "leads_campaign_id_fkey" }]) {
    assert.equal(isCampaignLeadsConflict(error), false);
  }
});
