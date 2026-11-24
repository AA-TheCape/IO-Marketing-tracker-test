import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildLeadListQuery, parseLeadListQuery, searchPattern } from "../src/lib/lead-discovery.ts";

const campaignId = "a66f63e1-1149-4ad2-b890-e1a82f8fb001";
const parse = (query) => parseLeadListQuery(new URLSearchParams(query));

test("discovery defaults and bounds, with all five statuses", () => {
  assert.deepEqual(parse(""), { ok: true, value: { page: 1, pageSize: 50 } });
  for (const status of ["New", "Contacted", "Qualified", "Converted", "Lost"]) {
    assert.deepEqual(parse(`page=10000&pageSize=100&campaignId=${campaignId}&status=${status}&search=%20Person%20`),
      { ok: true, value: { page: 10000, pageSize: 100, campaignId, status, search: "Person" } });
  }
  for (const invalid of ["page=0", "page=10001", "page=01", "page=1.1", "page=999999999999999999",
    "pageSize=0", "pageSize=101", "pageSize=1&pageSize=2", "page=1&page=2",
    "campaignId=bad", "status=Won", "search=", "search=%20%20", `search=${"x".repeat(101)}`,
    "search=a&search=b", "unknown=1"]) {
    assert.equal(parse(invalid).ok, false, invalid);
  }
});

test("NUL-containing search fails field validation before query construction", () => {
  for (const query of ["search=%00", "search=before%00after", "search=%20%00%20"]) {
    assert.deepEqual(parse(query), { ok: false, fieldErrors: { search: ["Must not contain NUL"] } });
  }
});

test("search escapes wildcard characters and binds all filters; ordering has UUID tie-breaker", () => {
  assert.equal(searchPattern("A%_!"), "%a!%!_!!%");
  const options = parse(`search=A%25_%21&campaignId=${campaignId}&status=New&page=2&pageSize=10`);
  assert.equal(options.ok, true);
  const { text, values } = buildLeadListQuery(options.value);
  assert.deepEqual(values, ["%a!%!_!!%", campaignId, "New", 10, 10]);
  assert.match(text, /lower\(name\) LIKE \$1 ESCAPE '!'/);
  assert.match(text, /lower\(email\) LIKE \$1 ESCAPE '!'/);
  assert.match(text, /lower\(source\) LIKE \$1 ESCAPE '!'/);
  assert.doesNotMatch(text, /lower\(notes\)/);
  assert.match(text, /campaign_id = \$2::uuid AND status = \$3/);
  assert.match(text, /ORDER BY created_at DESC, id DESC LIMIT \$4 OFFSET \$5$/);
  assert.deepEqual(buildLeadListQuery(parse("").value).values, [50, 0]);
});

test("both routes authenticate reads and counts aggregate directly from indexed leads", () => {
  const listRoute = readFileSync(new URL("../src/app/api/leads/route.ts", import.meta.url), "utf8");
  const countsRoute = readFileSync(new URL("../src/app/api/lead-counts/route.ts", import.meta.url), "utf8");
  const persistence = readFileSync(new URL("../src/lib/server/leads.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../migrations/0002_campaigns_and_leads.sql", import.meta.url), "utf8");
  for (const route of [listRoute, countsRoute]) {
    assert.match(route, /await guardRead\(request\)/);
    assert.match(route, /if \(!guard\.ok\) return guard\.response/);
  }
  assert.match(listRoute, /parseLeadListQuery\(new URL\(request.url\).searchParams\)/);
  assert.match(listRoute, /if \(!parsed\.ok\) return apiError\("VALIDATION_ERROR", "Invalid lead query", 400, parsed\.fieldErrors\);\s*return apiSuccess\(await listLeads\(parsed\.value\)\)/);
  assert.match(persistence, /count\(\*\) AS count FROM leads\s+GROUP BY campaign_id, status/);
  assert.match(persistence, /campaignId: row.campaign_id, status: row.status, count/);
  assert.match(migration, /leads_campaign_status_id_idx ON leads \(campaign_id, status, id\)/);
  for (const field of ["name", "email", "source"]) {
    assert.match(migration, new RegExp(`lower\\(${field}\\) gin_trgm_ops`));
  }
});
