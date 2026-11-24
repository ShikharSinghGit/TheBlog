import "server-only";

import DOMPurify from "isomorphic-dompurify";
import { cacheLife } from "next/cache";

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "section"
  );
}

/**
 * Render-time defence in depth: FastAPI already sanitizes on write (nh3), and we sanitize
 * again here before using `dangerouslySetInnerHTML`. While walking the DOM we also give
 * h2/h3 stable ids and collect a table of contents.
 */
export async function prepareArticleHtml(html: string): Promise<{ html: string; toc: TocItem[] }> {
  // jsdom reads the clock internally, so the work runs in a cache scope keyed by the input
  // HTML: it stays prerenderable, and identical content is only sanitized once.
  "use cache";
  cacheLife("max");

  const toc: TocItem[] = [];
  const used = new Map<string, number>();

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    if (el.nodeName === "H2" || el.nodeName === "H3") {
      const text = (el.textContent || "").trim();
      if (!text) return;
      const base = slugify(text);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const id = count === 0 ? base : `${base}-${count}`;
      el.setAttribute("id", id);
      toc.push({ id, text, level: el.nodeName === "H2" ? 2 : 3 });
    }
    if (el.nodeName === "A" && el.getAttribute("target") === "_blank") {
      el.setAttribute("rel", "noopener noreferrer nofollow");
    }
    if (el.nodeName === "IMG") {
      el.setAttribute("loading", "lazy");
      el.setAttribute("decoding", "async");
    }
  });

  try {
    const clean = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target"],
      FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select"],
      FORBID_ATTR: ["style"],
    });
    return { html: clean, toc };
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes");
  }
}
