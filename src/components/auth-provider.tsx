"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ApiResponse } from "@/lib/contracts";

type AuthState = "checking" | "authenticated" | "unauthenticated";
type AuthContextValue = {
  state: AuthState;
  signedIn: () => void;
  signedOut: () => void;
  /** Use for protected API calls so an expired/revoked session removes protected UI. */
  protectedFetch: (input: string, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>("checking");
  const sessionCheck = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    sessionCheck.current = controller;
    fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.ok) {
          const body: ApiResponse<{ administratorId: string }> = await response.json();
          if (controller.signal.aborted) return;
          if ("data" in body) { setState("authenticated"); return; }
        }
        setState("unauthenticated");
      })
      .catch(() => { if (!controller.signal.aborted) setState("unauthenticated"); });
    return () => controller.abort();
  }, []);

  const protectedFetch = useCallback(async (input: string, init?: RequestInit) => {
    const response = await fetch(input, { ...init, credentials: "same-origin", cache: "no-store" });
    if (response.status === 401) setState("unauthenticated");
    return response;
  }, []);

  return <AuthContext.Provider value={{ state, signedIn: () => { sessionCheck.current?.abort(); setState("authenticated"); },
    signedOut: () => { sessionCheck.current?.abort(); setState("unauthenticated"); }, protectedFetch }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth requires AuthProvider");
  return context;
}
