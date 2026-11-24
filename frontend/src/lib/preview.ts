import { toast } from "sonner";

import { api, errorMessage } from "@/lib/api/client";
import type { PreviewTokenResponse } from "@/lib/types";

/** Opens the noindex preview of a story in a new tab (window opened synchronously to dodge popup blockers). */
export async function openPreviewTab(postId: string): Promise<void> {
  const win = window.open("about:blank", "_blank");
  try {
    const res = await api<PreviewTokenResponse>(`/studio/posts/${postId}/preview-token`, { method: "POST" });
    if (win) win.location.href = res.path;
    else window.location.href = res.path;
  } catch (err) {
    win?.close();
    toast.error(`Couldn’t open the preview: ${errorMessage(err)}`);
  }
}
