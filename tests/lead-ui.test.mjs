import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const react = require("react");
const source = readFileSync("src/app/(protected)/leads/page.tsx", "utf8");
const helper = readFileSync("src/lib/lead-ui.ts", "utf8");
const statuses = ["New", "Contacted", "Qualified", "Converted", "Lost"];
function load(text, dependencies = {}) {
  const code = ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((name) => dependencies[name] ?? require(name), mod, mod.exports);
  return mod.exports;
}
const ui = load(helper, { "./contracts": { LEAD_STATUSES: statuses } });
const campaign = { id: "123e4567-e89b-12d3-a456-426614174000", name: "Launch", description: null };
const lead = { id: "123e4567-e89b-12d3-a456-426614174001", campaignId: campaign.id, name: "Ada", email: "ada@example.com", source: "Referral", status: "New", notes: "Follow up" };

function render(mode = "list", feedback = null) {
  // State in declaration order: campaigns, error/loading, leads, counts, errors/loading,
  // search and filters, page/revision, selected/mode/form, feedback/notice/busy.
  const values = [[campaign], "", false, [lead], [{ campaignId: campaign.id, status: "New", count: 1 }],
    "", "", false, false, "", "", "", "", 1, 0, mode === "create" ? null : lead,
    mode, { ...lead }, feedback, "", false];
  let index = 0;
  const Leads = load(source, {
    react: { ...react, useState: (initial) => [values[index++] ?? initial, () => {}], useEffect() {} },
    "next/link": { default: (props) => react.createElement("a", props) },
    "@/components/auth-provider": { useAuth: () => ({ protectedFetch: async () => {} }) },
    "@/lib/contracts": { LEAD_STATUSES: statuses },
    "@/lib/lead-ui": ui,
  }).default;
  return renderToStaticMarkup(react.createElement(Leads));
}

test("protected lead list, discovery, count matrix and page navigation render", () => {
  const html = render();
  assert.match(readFileSync("src/app/(protected)/layout.tsx", "utf8"), /ProtectedShell/);
  for (const label of ["New lead", "Search name, email or source", "All campaigns", "All statuses", "View Ada", "Previous", "Next", "Page 1", "Counts by campaign and status", ...statuses]) assert.ok(html.includes(label), label);
  assert.match(html, /<td>1<\/td>/);
  assert.match(html, /<td>0<\/td>/);
  assert.doesNotMatch(source, /@\/lib\/server|process\.env|localStorage/);
});

test("create/edit and view show required fields, reassignment, errors and deletion controls", () => {
  const error = { message: "Invalid lead", fieldErrors: { email: ["Invalid email"], campaignId: ["Campaign does not exist"] } };
  for (const mode of ["create", "edit"]) {
    const html = render(mode, error);
    for (const field of ["campaignId", "name", "email", "source", "status", "notes"]) assert.match(html, new RegExp(`name="${field}"`));
    assert.match(html, /Campaign does not exist/);
    assert.match(html, /Invalid email/);
    assert.match(html, /Save lead/);
  }
  const detail = render("view");
  assert.match(detail, /Follow up/);
  assert.match(detail, /Edit lead/);
  assert.match(detail, /Delete lead/);
});

test("list and count query contracts, bounded pagination and CRUD calls", () => {
  assert.equal(ui.leadListUrl({ search: " Ada & Co ", campaignId: campaign.id, status: "New", page: 2 }),
    `/api/leads?page=2&pageSize=25&search=Ada+%26+Co&campaignId=${campaign.id}&status=New`);
  assert.deepEqual(ui.countRows([campaign], [{ campaignId: campaign.id, status: "Converted", count: 3 }])[0].values,
    { New: 0, Contacted: 0, Qualified: 0, Converted: 3, Lost: 0 });
  for (const route of ["/api/campaigns", "/api/leads", "/api/lead-counts"]) assert.ok(source.includes(route));
  assert.match(source, /method: editing \? "PATCH" : "POST"/);
  assert.match(source, /method: "DELETE"/);
  assert.match(source, /window\.confirm/);
  assert.match(source, /request<Lead>\(`\/api\/leads\/\$\{encodeURIComponent\(id\)\}`\)/);
  assert.match(source, /page >= LEAD_MAX_PAGE/);
  assert.match(source, /leads\.length < LEAD_PAGE_SIZE/);
  assert.match(source, /setPage\(1\)/);
  assert.match(source, /protectedFetch\(url, init\)/);
  assert.match(readFileSync("src/app/api/leads/route.ts", "utf8"), /parseLeadListQuery/);
  assert.match(readFileSync("src/app/api/lead-counts/route.ts", "utf8"), /leadCounts\(\)/);
});

test("API validation and missing campaign feedback remain visible", () => {
  assert.deepEqual(ui.leadFailure(400, { error: { code: "VALIDATION_ERROR", message: "Invalid lead", fieldErrors: { email: ["Invalid email"] } } }),
    { message: "Invalid lead", fieldErrors: { email: ["Invalid email"] } });
  assert.match(ui.leadFailure(404, { error: { code: "NOT_FOUND", message: "Campaign not found", fieldErrors: { campaignId: ["Campaign does not exist"] } } }).message, /Choose an existing campaign/);
  assert.match(ui.leadFailure(401, null).message, /Sign in again/);
  assert.match(ui.leadFailure(403, null).message, /not authorized/);
});
