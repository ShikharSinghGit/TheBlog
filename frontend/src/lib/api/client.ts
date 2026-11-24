import type { ApiErrorBody } from "@/lib/types";

/** Error thrown by `api()` for any non-2xx response from the BFF proxy. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, body: Partial<ApiErrorBody> | null) {
    super(body?.error?.message || `Request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.error?.code || "unknown_error";
    this.details = body?.error?.details;
  }

  get isConflict() {
    return this.status === 409 && this.code === "version_conflict";
  }
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Browser-side client for studio calls. Requests go to the same-origin BFF proxy
 * (`/api/backend/...`), which attaches the bearer token from HttpOnly cookies.
 */
export async function api<T>(path: string, options: { method?: Method; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(`/api/backend${path.startsWith("/") ? path : `/${path}`}`, {
    method: options.method ?? "GET",
    headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
    credentials: "same-origin",
  });

  if (res.status === 401 && typeof window !== "undefined") {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    // Full navigation on purpose: the session is gone, so reset all client state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${next}`);
  }

  if (!res.ok) {
    let body: Partial<ApiErrorBody> | null = null;
    try {
      body = (await res.json()) as Partial<ApiErrorBody>;
    } catch {
      body = null;
    }
    throw new ApiError(res.status, body);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}
