import type { Metadata } from "next";

import { UsersManager } from "@/components/studio/users-manager";
import { requireUser } from "@/lib/api/session";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  // Server-side role gate (FastAPI also enforces ADMIN on every /admin endpoint).
  await requireUser(["ADMIN"]);
  return <UsersManager />;
}
