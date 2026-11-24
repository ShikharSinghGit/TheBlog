import type { Metadata } from "next";

import { AuditLogTable } from "@/components/studio/audit-log-table";
import { requireUser } from "@/lib/api/session";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogsPage() {
  // Server-side role gate (FastAPI also enforces ADMIN on every /admin endpoint).
  await requireUser(["ADMIN"]);
  return <AuditLogTable />;
}
