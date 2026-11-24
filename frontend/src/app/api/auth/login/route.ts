import { NextResponse, type NextRequest } from "next/server";

import { apiUrl, tokenCookies } from "@/lib/auth-cookies";
import { forwardedFor, isSameOrigin, jsonError } from "@/lib/server/request";
import type { ApiErrorBody, TokenPair } from "@/lib/types";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-origin request rejected");

  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Invalid JSON body");
  }
  if (typeof body.email !== "string" || typeof body.password !== "string") {
    return jsonError(422, "validation_error", "Email and password are required");
  }

  let upstream: Response;
  try {
    const xff = forwardedFor(request);
    upstream = await fetch(apiUrl("/auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(xff ? { "X-Forwarded-For": xff } : {}) },
      body: JSON.stringify({ email: body.email, password: body.password }),
      cache: "no-store",
    });
  } catch {
    return jsonError(502, "bad_gateway", "Authentication service is unavailable");
  }

  if (!upstream.ok) {
    const err = (await upstream.json().catch(() => null)) as ApiErrorBody | null;
    return Response.json(err ?? { error: { code: "unauthorized", message: "Invalid credentials" } }, { status: upstream.status });
  }

  const tokens = (await upstream.json()) as TokenPair;
  const res = NextResponse.json({ user: tokens.user });
  for (const c of tokenCookies(tokens)) res.cookies.set(c.name, c.value, c.options);
  return res;
}
