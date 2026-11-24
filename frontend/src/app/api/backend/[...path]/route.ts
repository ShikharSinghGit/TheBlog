import { NextResponse, type NextRequest } from "next/server";

import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTokenNeedsRefresh,
  apiUrl,
  clearedCookies,
  refreshTokens,
  tokenCookies,
  type CookieSpec,
} from "@/lib/auth-cookies";
import { forwardedFor, isSameOrigin, jsonError } from "@/lib/server/request";

/**
 * BFF proxy: browser → /api/backend/<path> → FastAPI /api/v1/<path> with the bearer token
 * taken from HttpOnly cookies. Refreshes (and rotates cookies) when the access token is
 * expiring or FastAPI answers 401.
 */

// Token-issuing endpoints are only reachable through the dedicated /api/auth/* handlers,
// so raw tokens never reach browser JavaScript.
const BLOCKED = new Set(["auth/login", "auth/register", "auth/refresh", "auth/logout"]);

type Ctx = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  const joined = path.map(encodeURIComponent).join("/");
  if (BLOCKED.has(path.join("/"))) return jsonError(404, "not_found", "Not found");
  if (request.method !== "GET" && !isSameOrigin(request)) {
    return jsonError(403, "forbidden", "Cross-origin request rejected");
  }

  let access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let rotated: CookieSpec[] | null = null;

  const doRefresh = async () => {
    if (!refresh) return false;
    const tokens = await refreshTokens(refresh);
    if (!tokens) return false;
    access = tokens.access_token;
    rotated = tokenCookies(tokens);
    return true;
  };

  if (accessTokenNeedsRefresh(access) && refresh) await doRefresh();

  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  const target = `${apiUrl(`/${joined}`)}${request.nextUrl.search}`;

  const send = () => {
    const headers = new Headers();
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("Content-Type", contentType);
    headers.set("Accept", "application/json");
    if (access) headers.set("Authorization", `Bearer ${access}`);
    const xff = forwardedFor(request);
    if (xff) headers.set("X-Forwarded-For", xff);
    const ua = request.headers.get("user-agent");
    if (ua) headers.set("User-Agent", ua);
    return fetch(target, { method: request.method, headers, body, cache: "no-store" });
  };

  let upstream: Response;
  try {
    upstream = await send();
    if (upstream.status === 401 && !rotated && (await doRefresh())) {
      upstream = await send();
    }
  } catch {
    return jsonError(502, "bad_gateway", "API is unavailable");
  }

  const resHeaders = new Headers();
  const ct = upstream.headers.get("content-type");
  if (ct) resHeaders.set("Content-Type", ct);
  const rid = upstream.headers.get("x-request-id");
  if (rid) resHeaders.set("X-Request-ID", rid);
  resHeaders.set("Cache-Control", "no-store");

  const payload = upstream.status === 204 ? null : await upstream.arrayBuffer();
  const res = new NextResponse(payload, { status: upstream.status, headers: resHeaders });

  const cookiesToSet: CookieSpec[] | null = upstream.status === 401 ? clearedCookies() : rotated;
  for (const c of cookiesToSet ?? []) res.cookies.set(c.name, c.value, c.options);
  return res;
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
