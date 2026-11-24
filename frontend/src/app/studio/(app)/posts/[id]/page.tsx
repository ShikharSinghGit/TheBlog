import type { Metadata } from "next";
import { Suspense } from "react";

import { PostEditor } from "@/components/studio/editor/post-editor";

export const metadata: Metadata = { title: "Edit post" };

async function EditorLoader({ params }: Pick<PageProps<"/studio/posts/[id]">, "params">) {
  const { id } = await params;
  return <PostEditor postId={id} />;
}

export default function EditPostPage(props: PageProps<"/studio/posts/[id]">) {
  return (
    <Suspense>
      <EditorLoader params={props.params} />
    </Suspense>
  );
}
