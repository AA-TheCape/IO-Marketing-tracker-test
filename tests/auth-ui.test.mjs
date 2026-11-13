import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const authUI = readFileSync("src/components/auth-provider.tsx", "utf8");
const loginUI = readFileSync("src/app/sign-in/page.tsx", "utf8");
const navUI = readFileSync("src/components/protected-shell.tsx", "utf8");

// Load client components into a server-side render with browser navigation mocked.
// This checks visible states without requiring a database or a browser session.
function component(source, state) {
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const mod = { exports: {} };
  const mockedRequire = (name) => {
    if (name === "next/link") return { default: ({ href, children, ...props }) =>
      require("react").createElement("a", { href, ...props }, children) };
    if (name === "next/navigation") return { useRouter: () => ({ replace() {} }), usePathname: () => "/campaigns" };
    if (name === "./auth-provider" || name === "@/components/auth-provider") return { useAuth: () => ({ state, signedIn() {}, signedOut() {} }) };
    return require(name);
  };
  new Function("require", "module", "exports", code)(mockedRequire, mod, mod.exports);
  return mod.exports.default ?? mod.exports.ProtectedShell;
}

test("unauthenticated protected screen never renders its links or content", () => {
  const Shell = component(navUI, "unauthenticated");
  const html = renderToStaticMarkup(require("react").createElement(Shell, null, "private records"));
  assert.match(html, /Redirecting to sign in/);
  assert.doesNotMatch(html, /private records|Sign out|Campaigns|Leads/);
});

test("authenticated shell exposes reusable campaign and lead navigation and sign-out", () => {
  const Shell = component(navUI, "authenticated");
  const html = renderToStaticMarkup(require("react").createElement(Shell, null, "private records"));
  assert.match(html, /href="\/campaigns"[^>]*aria-current="page"/);
  assert.match(html, /href="\/leads"/);
  assert.match(html, /Sign out/);
  assert.match(html, /private records/);
});

test("sign-in renders a password-only form and checks session before showing it", () => {
  const SignIn = component(loginUI, "unauthenticated");
  const html = renderToStaticMarkup(require("react").createElement(SignIn));
  assert.match(html, /type="password"/);
  assert.match(html, /autocomplete="current-password"/i);
  assert.doesNotMatch(html, /localStorage|sessionStorage/);
  const CheckingSignIn = component(loginUI, "checking");
  assert.doesNotMatch(renderToStaticMarkup(require("react").createElement(CheckingSignIn)), /type="password"/);
});

test("browser auth uses committed routes, cookie credentials, and 401 invalidation", () => {
  assert.match(loginUI, /fetch\("\/api\/auth\/login"/);
  assert.match(loginUI, /JSON\.stringify\(\{ password: credential \}\)/);
  assert.match(navUI, /fetch\("\/api\/auth\/logout"/);
  assert.match(authUI, /fetch\("\/api\/auth\/session"/);
  assert.match(authUI, /response\.status === 401/);
  for (const source of [authUI, loginUI, navUI]) {
    assert.match(source, /credentials: "same-origin"/);
    assert.doesNotMatch(source, /localStorage|sessionStorage|@\/lib\/server|process\.env/);
  }
});
