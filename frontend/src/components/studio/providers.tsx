"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";

import { ApiError } from "@/lib/api/client";
import type { Role, UserOut } from "@/lib/types";

const UserContext = createContext<UserOut | null>(null);

export function useStudioUser(): UserOut {
  const user = useContext(UserContext);
  if (!user) throw new Error("useStudioUser must be used inside <StudioProviders>");
  return user;
}

export function hasRole(user: Pick<UserOut, "role">, ...roles: Role[]): boolean {
  return roles.includes(user.role);
}

export function isEditor(user: Pick<UserOut, "role">): boolean {
  return hasRole(user, "EDITOR", "ADMIN");
}

export function StudioProviders({ user, children }: { user: UserOut; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <UserContext.Provider value={user}>{children}</UserContext.Provider>
    </QueryClientProvider>
  );
}
