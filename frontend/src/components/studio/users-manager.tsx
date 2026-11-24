"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useStudioUser } from "@/components/studio/providers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api/client";
import { Avatar } from "@/components/site/avatar";
import { ROLE_LABEL } from "@/lib/labels";
import { ROLES, type Role, type UserOut } from "@/lib/types";

function CreateUserDialog() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role>("AUTHOR");

  const create = useMutation({
    mutationFn: (body: { email: string; password: string; display_name: string; role: Role }) =>
      api<UserOut>("/admin/users", { method: "POST", body }),
    onSuccess: (u) => {
      toast.success(`${u.display_name} has joined the team`);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setOpen(false);
      setRole("AUTHOR");
    },
    onError: (err) => toast.error(`We couldn’t add that teammate: ${errorMessage(err)}`),
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    if (password.length < 10) {
      toast.error("Choose a password with at least 10 characters");
      return;
    }
    create.mutate({
      email: String(f.get("email") ?? "").trim(),
      display_name: String(f.get("display_name") ?? "").trim(),
      password,
      role,
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden /> Add Teammate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add a teammate</DialogTitle>
            <DialogDescription>Share the starting password securely. They can sign in right away.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="new-name">Full name</Label>
            <Input id="new-name" name="display_name" required maxLength={100} placeholder="Ada Lovelace" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-email">Email</Label>
            <Input id="new-email" name="email" type="email" required autoComplete="off" placeholder="ada@example.com" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-password">Starting password</Label>
            <Input id="new-password" name="password" type="password" required minLength={10} autoComplete="new-password" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-role">Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger id="new-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Add to team
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UsersManager() {
  const me = useStudioUser();
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: ["admin-users"], queryFn: ({ signal }) => api<UserOut[]>("/admin/users", { signal }) });

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: Role; is_active?: boolean }) =>
      api<UserOut>(`/admin/users/${id}`, { method: "PATCH", body }),
    onSuccess: (u) => {
      queryClient.setQueryData<UserOut[]>(["admin-users"], (old) => old?.map((x) => (x.id === u.id ? u : x)));
      toast.success(`Saved changes for ${u.display_name}`);
    },
    onError: (err) => toast.error(`We couldn’t save that change: ${errorMessage(err)}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Team &amp; Roles</h1>
          <p className="mt-1 text-sm text-muted-foreground">Decide who can write, edit and publish. Deactivated people can’t sign in.</p>
        </div>
        <CreateUserDialog />
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Access</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isPending &&
              Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {users.isError && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-destructive">
                  We couldn’t load the team. {errorMessage(users.error)}
                </TableCell>
              </TableRow>
            )}
            {users.data?.map((u) => {
              const self = u.id === me.id;
              return (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    <span className="flex items-center gap-2.5">
                      <Avatar name={u.display_name} src={u.avatar_url} size={28} />
                      {u.display_name} {self && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                    </span>
                  </TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Select
                      value={u.role}
                      disabled={self || update.isPending}
                      onValueChange={(v) => update.mutate({ id: u.id, role: v as Role })}
                    >
                      <SelectTrigger className="w-32" aria-label={`Role for ${u.email}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={u.is_active}
                      disabled={self || update.isPending}
                      onCheckedChange={(checked) => update.mutate({ id: u.id, is_active: checked })}
                      aria-label={`${u.is_active ? "Pause access for" : "Restore access for"} ${u.email}`}
                    />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{format(new Date(u.created_at), "PP")}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
