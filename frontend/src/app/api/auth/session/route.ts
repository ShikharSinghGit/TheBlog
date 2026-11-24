import { NextResponse, type NextRequest } from "next/server";

import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTokenNeedsRefresh,
  apiUrl,
  clearedCookies,
  refreshTokens,
  tokenCookies,
} from "@/lib/auth-cookies";
import type { UserOut } from "@/lib/types";

/** Lightweight "who am I?" for public pages (navbar). Always 200; `user` is null when signed out. */
export async function GET(request: NextRequest) {
  const noStore = { "Cache-Control": "no-store" };
  let access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!access && !refresh) return NextResponse.json({ user: null }, { headers: noStore });

  const rotated = accessTokenNeedsRefresh(access) && refresh ? await refreshTokens(refresh) : null;
  if (rotated) access = rotated.access_token;

  let user: UserOut | null = null;
  let rejected = false;
  if (access) {
    try {
      const res = await fetch(apiUrl("/auth/me"), { headers: { Authorization: `Bearer ${access}` }, cache: "no-store" });
      if (res.ok) user = (await res.json()) as UserOut;
      else if (res.status === 401) rejected = true;
    } catch {
      /* API unreachable: report signed-out without clearing cookies */
    }
  }

  const res = NextResponse.json({ user: user?.is_active ? user : null }, { headers: noStore });
  if (user && rotated) for (const c of tokenCookies(rotated)) res.cookies.set(c.name, c.value, c.options);
  if (rejected || (!user && !access && refresh && !rotated)) for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
  return res;
}
