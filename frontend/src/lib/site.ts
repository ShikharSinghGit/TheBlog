export const siteConfig = {
  name: process.env.NEXT_PUBLIC_SITE_NAME || "The Blog",
  description: "Essays, notes and tutorials.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, ""),
};

export function absoluteUrl(path = "/"): string {
  return `${siteConfig.url}${path.startsWith("/") ? path : `/${path}`}`;
}
