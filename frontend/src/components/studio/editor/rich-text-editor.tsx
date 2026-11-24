"use client";

import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Check,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Undo2,
  Unlink,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorMessage } from "@/lib/api/client";
import { uploadImage } from "@/lib/image";
import { cn } from "@/lib/utils";

/** "⌘" on Apple devices, "Ctrl" elsewhere. Only called while a tooltip is open (client-side), so no hydration mismatch. */
function mod(key: string, opts: { shift?: boolean; alt?: boolean } = {}): string {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac
    ? `${opts.alt ? "⌥" : ""}${opts.shift ? "⇧" : ""}⌘${key}`
    : `Ctrl+${opts.alt ? "Alt+" : ""}${opts.shift ? "Shift+" : ""}${key}`;
}

function ToolbarButton({
  label,
  shortcut,
  onClick,
  active,
  disabled,
  children,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          className={cn(
            "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
            active && "bg-brand/10 text-brand hover:bg-brand/15 hover:text-brand",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <kbd className="ml-2 rounded border border-background/20 px-1 font-mono text-[10px] opacity-80">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

function Toolbar({ editor, uploading, onPickImage, onLink }: { editor: Editor; uploading: boolean; onPickImage: () => void; onLink: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const c = () => editor.chain().focus();

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="sticky top-16 z-20 mx-auto flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border bg-card/90 p-1 shadow-card backdrop-blur-md"
    >
      <ToolbarButton label="Bold" shortcut={mod("B")} active={s.bold} onClick={() => c().toggleBold().run()}>
        <Bold />
      </ToolbarButton>
      <ToolbarButton label="Italic" shortcut={mod("I")} active={s.italic} onClick={() => c().toggleItalic().run()}>
        <Italic />
      </ToolbarButton>
      <ToolbarButton label="Strikethrough" shortcut={mod("S", { shift: true })} active={s.strike} onClick={() => c().toggleStrike().run()}>
        <Strikethrough />
      </ToolbarButton>
      <ToolbarButton label="Inline code" shortcut={mod("E")} active={s.code} onClick={() => c().toggleCode().run()}>
        <Code />
      </ToolbarButton>
      <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />
      <ToolbarButton label="Heading" shortcut={mod("2", { alt: true })} active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>
        <Heading2 />
      </ToolbarButton>
      <ToolbarButton label="Subheading" shortcut={mod("3", { alt: true })} active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </ToolbarButton>
      <ToolbarButton label="Bulleted list" shortcut={mod("8", { shift: true })} active={s.bullet} onClick={() => c().toggleBulletList().run()}>
        <List />
      </ToolbarButton>
      <ToolbarButton label="Numbered list" shortcut={mod("7", { shift: true })} active={s.ordered} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered />
      </ToolbarButton>
      <ToolbarButton label="Quote" shortcut={mod("B", { shift: true })} active={s.quote} onClick={() => c().toggleBlockquote().run()}>
        <Quote />
      </ToolbarButton>
      <ToolbarButton label="Code block" shortcut={mod("C", { alt: true })} active={s.codeBlock} onClick={() => c().toggleCodeBlock().run()}>
        <SquareCode />
      </ToolbarButton>
      <ToolbarButton label="Divider" onClick={() => c().setHorizontalRule().run()}>
        <Minus />
      </ToolbarButton>
      <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />
      <ToolbarButton label="Link" shortcut={mod("K")} active={s.link} onClick={onLink}>
        <Link2 />
      </ToolbarButton>
      <ToolbarButton label="Add image" onClick={onPickImage} disabled={uploading}>
        {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
      </ToolbarButton>
      <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />
      <ToolbarButton label="Undo" shortcut={mod("Z")} disabled={!s.canUndo} onClick={() => c().undo().run()}>
        <Undo2 />
      </ToolbarButton>
      <ToolbarButton label="Redo" shortcut={mod("Z", { shift: true })} disabled={!s.canRedo} onClick={() => c().redo().run()}>
        <Redo2 />
      </ToolbarButton>
    </div>
  );
}

/** Inline link editor shown under the toolbar (⌘K). Replaces a blocking browser prompt. */
function LinkBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState(() => (editor.getAttributes("link").href as string | undefined) ?? "");
  const hadLink = editor.isActive("link");

  function apply() {
    const value = url.trim();
    if (value === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      onClose();
      return;
    }
    if (!/^(https?:|mailto:|\/|#)/i.test(value)) {
      toast.error("Links should start with https://, http://, mailto:, / or #");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: value }).run();
    onClose();
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}
      className="sticky top-[7.25rem] z-20 mx-auto mt-2 flex w-full max-w-md items-center gap-1.5 rounded-xl border bg-card p-1.5 shadow-card"
    >
      <Link2 className="ml-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste or type a link…" aria-label="Link address" className="h-8 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none" />
      <Button type="submit" size="sm" aria-label="Apply link">
        <Check aria-hidden /> Apply
      </Button>
      {hadLink && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Remove link"
          onClick={() => {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
            onClose();
          }}
        >
          <Unlink />
        </Button>
      )}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Cancel" onClick={onClose}>
        <X />
      </Button>
    </form>
  );
}

export function RichTextEditor({
  initialHtml,
  editable,
  onChange,
}: {
  initialHtml: string;
  editable: boolean;
  onChange: (html: string) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  async function insertImages(files: File[], pos?: number) {
    const editor = editorRef.current;
    if (!editor || !files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const toastId = toast.loading(`Uploading ${file.name}…`);
        try {
          const src = await uploadImage(file);
          const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
          const chain = editor.chain().focus();
          (pos !== undefined ? chain.insertContentAt(pos, { type: "image", attrs: { src, alt } }) : chain.setImage({ src, alt })).run();
          toast.success("Image added to your story", { id: toastId });
        } catch (err) {
          toast.error(`We couldn’t upload ${file.name}: ${errorMessage(err)}`, { id: toastId });
        }
      }
    } finally {
      setUploading(false);
    }
  }

  const editor = useEditor({
    // Required with SSR/App Router: render only on the client to avoid hydration mismatches.
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editable,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: { rel: "noopener noreferrer nofollow", target: null },
        },
      }),
      Image.configure({ HTMLAttributes: { loading: "lazy" } }),
      Placeholder.configure({ placeholder: "Start writing your story…" }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class: "article-body prose prose-lg prose-neutral dark:prose-invert max-w-none py-6 focus:outline-none",
        "aria-label": "Post content",
        role: "textbox",
        "aria-multiline": "true",
      },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
          event.preventDefault();
          setLinkOpen(true);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        void insertImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        void insertImages(files, coords?.pos);
        return true;
      },
    },
    onCreate: ({ editor: e }) => {
      editorRef.current = e;
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable);
  }, [editor, editable]);

  if (!editor) {
    return <div className="min-h-112 animate-pulse rounded-2xl bg-muted/50" aria-busy="true" aria-label="Loading editor" />;
  }

  return (
    <div>
      {editable && (
        <>
          <Toolbar editor={editor} uploading={uploading} onPickImage={() => fileInput.current?.click()} onLink={() => setLinkOpen((o) => !o)} />
          {linkOpen && <LinkBar editor={editor} onClose={() => { setLinkOpen(false); editor.commands.focus(); }} />}
        </>
      )}
      <EditorContent editor={editor} />
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void insertImages(files);
        }}
      />
    </div>
  );
}
