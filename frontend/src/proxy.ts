import { NextResponse, type NextRequest } from "next/server";

import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTokenNeedsRefresh,
  clearedCookies,
  refreshTokens,
  tokenCookies,
} from "@/lib/auth-cookies";

/**
 * Optimistic gate for /studio (and a bounce for signed-in visitors on /login and /signup). It only checks cookie presence (FastAPI is the real authority,
 * re-checked by the studio layout) and, when the access token is about to expire, rotates
 * the token pair so the server render that follows sees a fresh access token.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const isAuthPage = pathname === "/login" || pathname === "/signup";

  if (isAuthPage) {
    if (access && !accessTokenNeedsRefresh(access)) {
      return NextResponse.redirect(new URL("/studio", request.url));
    }
    return NextResponse.next();
  }

  const toLogin = () => {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    const res = NextResponse.redirect(url);
    for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
    return res;
  };

  if (!access && !refresh) return toLogin();

  if (accessTokenNeedsRefresh(access)) {
    if (!refresh) return toLogin();
    const tokens = await refreshTokens(refresh);
    if (!tokens) return toLogin();

    const cookies = tokenCookies(tokens);
    // Forward the new tokens to this request's render...
    request.cookies.set(ACCESS_COOKIE, tokens.access_token);
    request.cookies.set(REFRESH_COOKIE, tokens.refresh_token);
    const res = NextResponse.next({ request: { headers: request.headers } });
    // ...and persist them in the browser.
    for (const c of cookies) res.cookies.set(c.name, c.value, c.options);
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/studio", "/studio/:path*", "/login", "/signup"],
};
