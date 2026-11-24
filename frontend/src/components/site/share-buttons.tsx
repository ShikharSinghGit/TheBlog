"use client";

import { Check, Link2, Mail, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function ShareButtons({ title, path }: { title: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => new URL(path, window.location.origin).toString();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn’t copy the link. Copy it from the address bar instead.");
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: url() });
      } catch {
        /* dismissed by the user */
      }
    }
  }

  const open = (href: string) => window.open(href, "_blank", "noopener,noreferrer");
  const text = encodeURIComponent(title);

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={copy}>
        {copied ? <Check aria-hidden /> : <Link2 aria-hidden />} {copied ? "Copied" : "Copy link"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label="Share this story">
            <Share2 aria-hidden /> Share
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {typeof navigator !== "undefined" && "share" in navigator && (
            <DropdownMenuItem onSelect={share}>
              <Share2 aria-hidden /> Share…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => open(`https://twitter.com/intent/tweet?text=${text}&url=${encodeURIComponent(url())}`)}>Post on X</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url())}`)}>Share on LinkedIn</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (window.location.href = `mailto:?subject=${text}&body=${encodeURIComponent(url())}`)}>
            <Mail aria-hidden /> Send by email
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
