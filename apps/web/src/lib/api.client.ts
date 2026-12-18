"use client";

export class ClientApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Browser-side API call through the same-origin /api proxy. */
export async function api<T = unknown>(
  path: string,
  init: Omit<RequestInit, "body"> & { body?: unknown } = {},
): Promise<T> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init.body && !isForm ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/public")) {
    // Full navigation is intentional so protected server layouts re-read the session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login";
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = Array.isArray(body.message) ? body.message.join(", ") : body.message ?? msg;
    } catch {}
    throw new ClientApiError(res.status, msg);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}

/** Logo / design file for a card order (PNG, JPG, WebP or PDF up to 4 MB). */
export async function uploadDesign(file: File): Promise<{ url: string; name: string; type: string; size: number }> {
  const form = new FormData();
  form.append("file", file);
  return api("/uploads/design", { method: "POST", body: form });
}

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const { url } = await api<{ url: string }>("/uploads/image", { method: "POST", body: form });
  return url;
}
