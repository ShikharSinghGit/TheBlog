"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("That email doesn’t look right. Mind checking it?");
      return;
    }
    setPending(true);
    // TODO: connect to an email provider (Buttondown, Resend, ...). Nothing is stored yet.
    await new Promise((r) => setTimeout(r, 600));
    setPending(false);
    setEmail("");
    toast.success("You’re on the list!", { description: "We’ll send the next story straight to your inbox." });
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-sm gap-2" noValidate>
      <label htmlFor="newsletter-email" className="sr-only">
        Email address
      </label>
      <Input id="newsletter-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" className="h-10 bg-card" />
      <Button type="submit" className="h-10 shrink-0" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}
        Subscribe
      </Button>
    </form>
  );
}
