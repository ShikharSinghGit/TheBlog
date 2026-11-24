"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Adds a header (language label + Copy button) to every code block in the article body.
 * Done after mount so the server-rendered, sanitized HTML stays untouched and the blocks
 * remain readable without JavaScript.
 */
export function CodeCopyEnhancer({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const cleanups: Array<() => void> = [];

    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.querySelector(".code-header")) return;
      const code = pre.querySelector("code");
      const lang = /language-([\w+-]+)/.exec(code?.className ?? "")?.[1] ?? "code";

      const header = document.createElement("div");
      header.className = "code-header";
      const label = document.createElement("span");
      label.textContent = lang;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.textContent = "Copy";
      button.setAttribute("aria-label", `Copy ${lang} code to clipboard`);

      let timer: ReturnType<typeof setTimeout>;
      const onClick = async () => {
        try {
          await navigator.clipboard.writeText(code?.textContent ?? pre.textContent ?? "");
          button.textContent = "Copied!";
          toast.success("Code copied to clipboard");
        } catch {
          button.textContent = "Press ⌘C";
        }
        clearTimeout(timer);
        timer = setTimeout(() => (button.textContent = "Copy"), 1800);
      };
      button.addEventListener("click", onClick);
      header.append(label, button);
      pre.prepend(header);
      cleanups.push(() => {
        button.removeEventListener("click", onClick);
        clearTimeout(timer);
        header.remove();
      });
    });

    return () => cleanups.forEach((fn) => fn());
  }, [rootId]);

  return null;
}
