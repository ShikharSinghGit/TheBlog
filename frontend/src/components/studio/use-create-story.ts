"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { api, errorMessage } from "@/lib/api/client";
import type { StudioPost } from "@/lib/types";

/** Title given to brand-new stories; the editor shows it as an empty headline field. */
export const PLACEHOLDER_TITLE = "Untitled story";

export function useCreateStory() {
  const router = useRouter();
  return useMutation({
    mutationFn: () => api<StudioPost>("/studio/posts", { method: "POST", body: { title: PLACEHOLDER_TITLE } }),
    onSuccess: (post) => router.push(`/studio/posts/${post.id}`),
    onError: (err) => toast.error(`We couldn’t start a new story: ${errorMessage(err)}`),
  });
}
