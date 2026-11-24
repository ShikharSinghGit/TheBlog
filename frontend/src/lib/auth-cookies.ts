// Cookie + token helpers shared by route handlers, the proxy, and server components.
// Deliberately free of `server-only`/`next/headers` so it also runs inside proxy.ts.
import type { TokenPair } from "@/lib/types";

export const ACCESS_COOKIE = "blog_at";
export const REFRESH_COOKIE = "blog_rt";

export function apiBaseUrl(): string {
  return (process.env.API_BASE_URL || "http://localhost:8000").replace(/\/+$/, "");
}

export function apiUrl(path: string): string {
  return `${apiBaseUrl()}/api/v1${path.startsWith("/") ? path : `/${path}`}`;
}

const secure = process.env.NODE_ENV === "production";

export interface CookieSpec {
  name: string;
  value: string;
  options: {
    httpOnly: true;
    secure: boolean;
    sameSite: "lax";
    path: string;
    maxAge: number;
  };
}

const REFRESH_MAX_AGE = 60 * 60 * 24 * Number(process.env.REFRESH_TOKEN_EXPIRE_DAYS || 14);

export function tokenCookies(tokens: Pick<TokenPair, "access_token" | "refresh_token" | "expires_in">): CookieSpec[] {
  const base = { httpOnly: true as const, secure, sameSite: "lax" as const, path: "/" };
  return [
    { name: ACCESS_COOKIE, value: tokens.access_token, options: { ...base, maxAge: tokens.expires_in } },
    { name: REFRESH_COOKIE, value: tokens.refresh_token, options: { ...base, maxAge: REFRESH_MAX_AGE } },
  ];
}

export function clearedCookies(): CookieSpec[] {
  const base = { httpOnly: true as const, secure, sameSite: "lax" as const, path: "/", maxAge: 0 };
  return [
    { name: ACCESS_COOKIE, value: "", options: base },
    { name: REFRESH_COOKIE, value: "", options: base },
  ];
}

/** Decode a JWT's `exp` claim (seconds) without verifying. Verification is FastAPI's job. */
export function jwtExpiry(token: string | undefined): number | null {
  if (!token) return null;
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}

/** True when the access token is missing or expires within `skewSeconds`. */
export function accessTokenNeedsRefresh(token: string | undefined, skewSeconds = 30): boolean {
  const exp = jwtExpiry(token);
  if (exp === null) return true;
  return exp * 1000 - Date.now() < skewSeconds * 1000;
}

/** Exchange a refresh token for a new, rotated token pair. Returns null on failure. */
export async function refreshTokens(refreshToken: string): Promise<TokenPair | null> {
  try {
    const res = await fetch(apiUrl("/auth/refresh"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as TokenPair;
  } catch {
    return null;
  }
}
