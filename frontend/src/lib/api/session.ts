import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ACCESS_COOKIE, apiUrl } from "@/lib/auth-cookies";
import type { Role, UserOut } from "@/lib/types";

/**
 * Data Access Layer for the studio. The proxy (src/proxy.ts) has already refreshed an
 * expiring access token before the render starts, so here we only validate it with FastAPI.
 */
export const getCurrentUser = cache(async (): Promise<UserOut | null> => {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  try {
    const res = await fetch(apiUrl("/auth/me"), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const user = (await res.json()) as UserOut;
    return user.is_active ? user : null;
  } catch {
    return null;
  }
});

export async function requireUser(roles?: Role[]): Promise<UserOut> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/studio");
  return user;
}
