/** Required server setting: APP_ORIGIN is the canonical public HTTPS origin, e.g. https://tracker.example.com. */
export function canonicalOrigin(value: string | undefined): string {
  if (!value) throw new Error("APP_ORIGIN must be configured with a canonical HTTPS origin");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("APP_ORIGIN must be a canonical HTTPS origin"); }
  if (url.protocol !== "https:" || url.origin !== value || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash || url.hostname === "") {
    throw new Error("APP_ORIGIN must be a canonical HTTPS origin without a path or credentials");
  }
  return value;
}

/** Never infer the expected origin from an attacker-controlled Host or forwarding header. */
export function sameWriteOrigin(origin: string | null, expected: string): boolean {
  return origin !== null && origin === canonicalOrigin(expected);
}
