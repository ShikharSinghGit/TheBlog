import "server-only";

import type { NextRequest } from "next/server";

/** Reject cross-origin state-changing requests (CSRF defence on top of SameSite=Lax). */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Non-browser clients and same-origin GETs may omit Origin; fall back to Sec-Fetch-Site.
    const site = request.headers.get("sec-fetch-site");
    return site === null || site === "same-origin" || site === "none";
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function forwardedFor(request: NextRequest): string | undefined {
  return request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? undefined;
}

export function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message, details: null } }, { status });
}
