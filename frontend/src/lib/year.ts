import { cacheLife } from "next/cache";

/** `new Date()` is not allowed while prerendering a server component, so read it in a cache scope. */
export async function currentYear(): Promise<number> {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}
