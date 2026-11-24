import { NextResponse, type NextRequest } from "next/server";

import { ACCESS_COOKIE, REFRESH_COOKIE, apiUrl, clearedCookies } from "@/lib/auth-cookies";
import { isSameOrigin, jsonError } from "@/lib/server/request";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-origin request rejected");

  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  if (refresh) {
    // Best effort: revoke server-side; cookies are cleared regardless.
    await fetch(apiUrl("/auth/logout"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      body: JSON.stringify({ refresh_token: refresh }),
      cache: "no-store",
    }).catch(() => undefined);
  }

  const res = new NextResponse(null, { status: 204 });
  for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
  return res;
}
