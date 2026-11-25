import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = readFileSync("src/app/(protected)/campaigns/page.tsx", "utf8");
const errors = readFileSync("src/lib/campaign-ui.ts", "utf8");
const shell = readFileSync("src/app/(protected)/layout.tsx", "utf8");
const react = require("react");

function load(source, dependencies = {}) {
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((name) => dependencies[name] ?? require(name), mod, mod.exports);
  return mod.exports;
}

const { campaignFailure } = load(errors);

test("protected campaign screen renders list and create control through existing shell", () => {
  const Campaigns = load(source, {
    "@/components/auth-provider": { useAuth: () => ({ protectedFetch: async () => {} }) },
    "@/lib/campaign-ui": { campaignFailure },
  }).default;
  const html = renderToStaticMarkup(react.createElement(Campaigns));
  assert.match(shell, /ProtectedShell/);
  assert.match(html, /Campaign list/);
  assert.match(html, /New campaign/);
  assert.match(html, /Loading campaigns/);
  assert.match(html, /removed or reassigned/);
  assert.doesNotMatch(source, /@\/lib\/server|process\.env|localStorage/);
});

test("campaign detail, create and edit forms show the shared fields and controls", () => {
  const record = { id: "123e4567-e89b-12d3-a456-426614174000", name: "Launch", description: "Spring campaign" };
  function render(mode) {
    const values = [[record], mode === "create" ? null : record, mode,
      { name: record.name, description: record.description }, null, "", false, false];
    let index = 0;
    const Campaigns = load(source, {
      react: { ...react, useState: (initial) => [values[index++] ?? initial, () => {}], useEffect() {} },
      "@/components/auth-provider": { useAuth: () => ({ protectedFetch: async () => {} }) },
      "@/lib/campaign-ui": { campaignFailure },
    }).default;
    return renderToStaticMarkup(react.createElement(Campaigns));
  }
  const detail = render("view");
  assert.match(detail, /Campaign details/);
  assert.match(detail, /Spring campaign/);
  assert.match(detail, /Edit campaign/);
  assert.match(detail, /Delete campaign/);
  const create = render("create");
  assert.match(create, /name="name"/);
  assert.match(create, /name="description"/);
  assert.match(create, /Save campaign/);
  assert.match(render("edit"), /Edit campaign/);
});

test("campaign actions use every committed CRUD route and shared field names", () => {
  assert.match(source, /request<Campaign\[\]>\("\/api\/campaigns"\)/);
  assert.match(source, /request<Campaign>\(`\/api\/campaigns\/\$\{encodeURIComponent\(id\)\}`\)/);
  assert.match(source, /method: editing \? "PATCH" : "POST"/);
  assert.match(source, /method: "DELETE"/);
  assert.match(source, /window\.confirm/);
  assert.match(source, /name: form\.name, description: form\.description/);
  assert.match(source, /fieldErrors\.name/);
  assert.match(source, /fieldErrors\.description/);
  assert.match(source, /protectedFetch\(url, init\)/);
});

test("validation, unauthorized, and restrictive deletion failures are actionable", () => {
  assert.deepEqual(campaignFailure(400, { error: { code: "VALIDATION_ERROR", message: "Invalid campaign", fieldErrors: { name: ["Name must be 1 to 200 characters"] } } }),
    { message: "Invalid campaign", fieldErrors: { name: ["Name must be 1 to 200 characters"] } });
  assert.match(campaignFailure(401, null).message, /Sign in again/);
  assert.match(campaignFailure(403, { error: { code: "FORBIDDEN", message: "Forbidden" } }).message, /not authorized/);
  const conflict = campaignFailure(409, { error: { code: "CONFLICT", message: "Remove or reassign associated leads before deleting this campaign" } });
  assert.match(conflict.message, /Remove or reassign/);
  assert.match(conflict.message, /No leads were removed/);
  assert.match(readFileSync("src/app/api/campaigns/[id]/route.ts", "utf8"), /isCampaignLeadsConflict/);
});
