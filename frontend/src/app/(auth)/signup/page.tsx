import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: false } };

export default function SignupPage() {
  return (
    <AuthShell title="Start writing today" subtitle="Create a free account and share your first story in minutes.">
      <Suspense>
        <AuthForm mode="signup" />
      </Suspense>
    </AuthShell>
  );
}
