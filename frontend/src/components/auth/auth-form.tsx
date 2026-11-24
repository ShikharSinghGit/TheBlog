"use client";

import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Mode = "login" | "signup";

const MIN_PASSWORD = 10;

function safeNext(next: string | null): string {
  // Same-site studio paths only, to avoid open redirects.
  return next && next.startsWith("/studio") && !next.startsWith("//") ? next : "/studio";
}

function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= MIN_PASSWORD) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  return { score, label: ["Too short", "Okay", "Good", "Strong", "Excellent"][pw.length < MIN_PASSWORD ? 0 : score] };
}

export function AuthForm({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const isSignup = mode === "signup";
  const strength = passwordStrength(password);
  const next = params.get("next");
  const otherHref = `${isSignup ? "/login" : "/signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (isSignup && password.length < MIN_PASSWORD) {
      setError(`Choose a password with at least ${MIN_PASSWORD} characters.`);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isSignup
            ? { display_name: form.get("name"), email: form.get("email"), password }
            : { email: form.get("email"), password: form.get("password") },
        ),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const code = body?.error?.code;
        setError(
          code === "invalid_credentials"
            ? "That email and password don’t match. Please try again."
            : code === "signup_disabled"
              ? "New sign-ups are paused right now. Ask an admin for an invite."
              : (body?.error?.message ?? (isSignup ? "We couldn’t create your account." : "We couldn’t sign you in.")),
        );
        setPending(false);
        return;
      }
      if (isSignup) toast.success("Welcome aboard! Your account is ready.");
      // Full page load on purpose: the session just changed, so start from a clean client state
      // (and skip the client-router prefetch of a route whose auth cookies were just rotated).
      window.location.assign(safeNext(next));
    } catch {
      setError("We couldn’t reach the server. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {isSignup && (
        <div className="space-y-2">
          <Label htmlFor="name">Your name</Label>
          <Input id="name" name="name" autoComplete="name" required autoFocus maxLength={120} placeholder="Ada Lovelace" className="h-10" />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete={isSignup ? "email" : "username"}
          required
          autoFocus={!isSignup}
          placeholder="you@example.com"
          className="h-10"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            minLength={isSignup ? MIN_PASSWORD : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isSignup ? `At least ${MIN_PASSWORD} characters` : "Your password"}
            className="h-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {isSignup && password.length > 0 && (
          <div className="space-y-1.5" aria-live="polite">
            <div className="flex gap-1" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1 flex-1 rounded-full bg-muted transition-colors",
                    i < strength.score && (strength.score <= 1 ? "bg-amber-500" : "bg-emerald-500"),
                  )}
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Password strength: {strength.label}</p>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {isSignup ? "Create account" : "Sign in"}
      </Button>

      {isSignup && (
        <p className="text-center text-xs text-muted-foreground">
          New accounts start as contributors: write and submit drafts for editorial review.
        </p>
      )}

      <p className="text-center text-sm text-muted-foreground">
        {isSignup ? "Already have an account?" : "New here?"}{" "}
        <Link href={otherHref} className="font-medium text-foreground underline underline-offset-4 hover:text-brand">
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
