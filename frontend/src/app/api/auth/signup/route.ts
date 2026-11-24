import { NextResponse, type NextRequest } from "next/server";

import { apiUrl, tokenCookies } from "@/lib/auth-cookies";
import { forwardedFor, isSameOrigin, jsonError } from "@/lib/server/request";
import type { ApiErrorBody, TokenPair } from "@/lib/types";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-origin request rejected");

  let body: { email?: unknown; password?: unknown; display_name?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Invalid JSON body");
  }
  if (typeof body.email !== "string" || typeof body.password !== "string" || typeof body.display_name !== "string") {
    return jsonError(422, "validation_error", "Name, email and password are required");
  }

  let upstream: Response;
  try {
    const xff = forwardedFor(request);
    upstream = await fetch(apiUrl("/auth/register"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(xff ? { "X-Forwarded-For": xff } : {}) },
      // Only these three fields are forwarded: the role can never be chosen from the browser.
      body: JSON.stringify({ email: body.email, password: body.password, display_name: body.display_name }),
      cache: "no-store",
    });
  } catch {
    return jsonError(502, "bad_gateway", "Sign-up is temporarily unavailable");
  }

  if (!upstream.ok) {
    const err = (await upstream.json().catch(() => null)) as ApiErrorBody | null;
    return Response.json(err ?? { error: { code: "bad_request", message: "Could not create your account" } }, { status: upstream.status });
  }

  const tokens = (await upstream.json()) as TokenPair;
  const res = NextResponse.json({ user: tokens.user }, { status: 201 });
  for (const c of tokenCookies(tokens)) res.cookies.set(c.name, c.value, c.options);
  return res;
}
