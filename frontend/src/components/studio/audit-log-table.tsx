"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api/client";
import type { AuditLogOut, Paginated } from "@/lib/types";

const ENTITY_TYPES: [string, string][] = [
  ["post", "Stories"],
  ["user", "People & sign-ins"],
  ["tag", "Topics"],
  ["media", "Media"],
];

export function AuditLogTable() {
  const [page, setPage] = useState(1);
  const [actionInput, setActionInput] = useState("");
  const action = useDeferredValue(actionInput.trim());
  const [entityType, setEntityType] = useState("ALL");

  const params = new URLSearchParams({ page: String(page), page_size: "50" });
  if (action) params.set("action", action);
  if (entityType !== "ALL") params.set("entity_type", entityType);

  const logs = useQuery({
    queryKey: ["audit-logs", { page, action, entityType }],
    queryFn: ({ signal }) => api<Paginated<AuditLogOut>>(`/admin/audit-logs?${params}`, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Audit Log</h1>
        <p className="mt-1 text-sm text-muted-foreground">A record of sign-ins, edits and publishing activity, newest first.</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          className="max-w-xs"
          placeholder="Filter by action, e.g. post.publish"
          aria-label="Filter by action"
          value={actionInput}
          onChange={(e) => {
            setActionInput(e.target.value);
            setPage(1);
          }}
        />
        <Select
          value={entityType}
          onValueChange={(v) => {
            setEntityType(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-40" aria-label="Filter by type of activity">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All activity</SelectItem>
            {ENTITY_TYPES.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="hidden lg:table-cell">Details</TableHead>
              <TableHead className="hidden md:table-cell">IP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.isPending &&
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {logs.isError && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-destructive">
                  We couldn’t load the activity log. {errorMessage(logs.error)}
                </TableCell>
              </TableRow>
            )}
            {logs.data?.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No activity matches your filter.
                </TableCell>
              </TableRow>
            )}
            {logs.data?.items.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="text-sm whitespace-nowrap">{format(new Date(log.created_at), "PP p")}</TableCell>
                <TableCell>{log.actor?.display_name ?? <span className="text-muted-foreground">Automatic</span>}</TableCell>
                <TableCell>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{log.action}</code>
                </TableCell>
                <TableCell className="text-sm">
                  {log.entity_type}
                  {log.entity_id && <span className="block max-w-40 truncate text-xs text-muted-foreground">{log.entity_id}</span>}
                </TableCell>
                <TableCell className="hidden max-w-96 lg:table-cell">
                  <code className="block truncate text-xs text-muted-foreground" title={JSON.stringify(log.metadata)}>
                    {Object.keys(log.metadata ?? {}).length ? JSON.stringify(log.metadata) : "—"}
                  </code>
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{log.ip_address ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {logs.data && logs.data.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground">
            Page {logs.data.page} of {logs.data.pages}
          </span>
          <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={page >= logs.data.pages}
            onClick={() => setPage((p) => p + 1)}
            aria-label="Next page"
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}
