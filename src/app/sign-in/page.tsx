"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { ApiResponse } from "@/lib/contracts";
import { useAuth } from "@/components/auth-provider";

export default function SignIn() {
  const { state, signedIn } = useAuth();
  const router = useRouter();
  const password = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (state === "authenticated") router.replace("/"); }, [state, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const credential = password.current?.value ?? "";
    if (password.current) password.current.value = "";
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: credential }),
      });
      const body: ApiResponse<{ administratorId: string; expiresAt: string }> = await response.json();
      if (!response.ok || !("data" in body)) {
        setError(response.status === 401 ? "Invalid password." : "Sign in failed. Please try again.");
        return;
      }
      signedIn();
      router.replace("/");
    } catch {
      setError("Sign in failed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (state !== "unauthenticated") return <p role="status">{state === "checking" ? "Checking session…" : "Redirecting…"}</p>;

  return <section className="sign-in" aria-labelledby="sign-in-title">
    <p className="eyebrow">Marketing Tracker</p>
    <h1 id="sign-in-title">Administrator sign in</h1>
    <form onSubmit={submit}>
      <label htmlFor="admin-password">Password</label>
      <input id="admin-password" ref={password} type="password" name="password" autoComplete="current-password" required disabled={pending} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
    <p>Use the <Link href="/admin/sign-in">email and password sign-in</Link> for ticket administration.</p>
  </section>;
}
