import type { Metadata } from "next";

import { PostsTable } from "@/components/studio/posts-table";

export const metadata: Metadata = { title: "Posts" };

export default function StudioPostsPage() {
  return <PostsTable />;
}
