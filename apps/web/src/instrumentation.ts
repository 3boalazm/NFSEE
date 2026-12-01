import type { Instrumentation } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

function cut(s: string | undefined, n: number): string | undefined {
  return s ? s.slice(0, n) : undefined;
}

/** Server-side errors (render, route handlers, actions, proxy) go to the API, which stores them and alerts admins. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  try {
    const e = err instanceof Error ? err : null;
    const digest =
      typeof err === "object" && err !== null && "digest" in err && (err as { digest?: unknown }).digest != null
        ? String((err as { digest: unknown }).digest)
        : undefined;
    // Prefer the route pattern (groups repeats); never send the query string, it can carry tokens.
    const route = context?.routePath || request?.path?.split("?")[0];
    await fetch(`${API_URL}/public/errors`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source: "web",
        name: cut(e?.name, 100),
        message: cut(e?.message || String(err) || "Unknown error", 1000) ?? "Unknown error",
        stack: cut(e?.stack, 8000),
        route: cut(route, 300),
        digest: cut(digest, 100),
      }),
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
  } catch {
    /* reporting must never throw */
  }
};
