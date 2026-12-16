"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ApiResponse } from "@/lib/contracts";
import { useAuth } from "./auth-provider";

export function ProtectedShell({ children }: { children: ReactNode }) {
  const { state, signedOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (state === "unauthenticated") router.replace("/sign-in");
  }, [state, router]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" });
      const body: ApiResponse<{ signedOut: boolean }> = await response.json();
      if (!response.ok || !("data" in body) || !body.data.signedOut) {
        if (response.status === 401) signedOut();
        else setError("Could not sign out. Please try again.");
        return;
      }
      signedOut();
      router.replace("/sign-in");
    } catch {
      setError("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  if (state !== "authenticated") return <p role="status">{state === "checking" ? "Checking session…" : "Redirecting to sign in…"}</p>;

  return <>
    <header className="site-header">
      <Link href="/" className="brand">Marketing Tracker</Link>
      <nav aria-label="Main navigation" className="site-nav">
        <Link href="/campaigns" aria-current={pathname === "/campaigns" ? "page" : undefined}>Campaigns</Link>
        <Link href="/leads" aria-current={pathname === "/leads" ? "page" : undefined}>Leads</Link>
        <Link href="/attribution" aria-current={pathname === "/attribution" ? "page" : undefined}>Attribution</Link>
        <Link href="/tickets" aria-current={pathname.startsWith("/tickets") ? "page" : undefined}>Tickets</Link>
      </nav>
      <button type="button" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
    </header>
    {error && <p role="alert">{error}</p>}
    <div className="page-content">{children}</div>
  </>;
}
