// Browser-side error reporting for the error boundaries (app/error.tsx, app/global-error.tsx).
// The API stores reports and alerts admins. Reporting must never throw or block the fallback UI.

const reported = new WeakSet<object>();

function cut(s: string | undefined, n: number): string | undefined {
  return s ? s.slice(0, n) : undefined;
}

export function reportBrowserError(error: unknown): void {
  try {
    if (typeof window === "undefined") return;
    if (typeof error === "object" && error !== null) {
      if (reported.has(error)) return;
      reported.add(error);
    }
    const e = error instanceof Error ? error : null;
    const digest =
      typeof error === "object" && error !== null && "digest" in error && (error as { digest?: unknown }).digest != null
        ? String((error as { digest: unknown }).digest)
        : undefined;
    const body = {
      source: "browser" as const,
      name: cut(e?.name, 100),
      message: cut(e?.message || String(error) || "Unknown error", 1000) ?? "Unknown error",
      stack: cut(e?.stack, 8000),
      route: cut(window.location.pathname, 300),
      digest: cut(digest, 100),
    };
    void fetch("/api/public/errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    /* never let reporting break the error UI */
  }
}
