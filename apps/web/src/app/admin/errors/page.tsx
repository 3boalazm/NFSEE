import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Badge, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import { type BadgeColor, cnTab, type ErrorEvent, fmtDate, nf, param, relTime, requestTime } from "../_components/shared";
import { ResolveButton } from "./ResolveButton";

export const metadata = { title: "Errors" };

const STATES = [
  { key: "open", label: "Open" },
  { key: "resolved", label: "Resolved" },
  { key: "all", label: "All" },
] as const;
type State = (typeof STATES)[number]["key"];

const SOURCE: Record<ErrorEvent["source"], { label: string; color: BadgeColor }> = {
  api: { label: "API", color: "violet" },
  web: { label: "Web server", color: "blue" },
  browser: { label: "Browser", color: "amber" },
};

function pretty(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && Object.keys(v as object).length === 0) return null;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

export default async function AdminErrorsPage(props: PageProps<"/admin/errors">) {
  const sp = await props.searchParams;
  const raw = param(sp, "state");
  const state: State = raw === "resolved" || raw === "all" ? raw : "open";
  const data = await authedApi<{ items: ErrorEvent[]; open: number }>(`/admin/errors?state=${state}`);
  // One timestamp for the whole render keeps relative times consistent.
  const now = requestTime();

  return (
    <div>
      <PageHeader
        title="Errors"
        subtitle="Server and browser errors, grouped. Admins get an email for each new error or regression."
      />

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {STATES.map((s) => (
          <Link key={s.key} href={s.key === "open" ? "/admin/errors" : `/admin/errors?state=${s.key}`} className={cnTab(state === s.key)}>
            {s.label}
            {s.key === "open" && <span className="tabular-nums opacity-70">{nf.format(data.open)}</span>}
          </Link>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {data.items.length === 0 && (
          <p className="px-4 py-12 text-center text-sm text-muted">
            {state === "open" ? "No open errors. Nice." : "Nothing here."}
          </p>
        )}
        <ul className="divide-y divide-border">
          {data.items.map((e) => {
            const src = SOURCE[e.source] ?? { label: e.source, color: "gray" as const };
            const meta = pretty(e.lastMeta);
            return (
              <li key={e.id} className="px-4 py-3.5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge color={src.color}>{src.label}</Badge>
                      {e.resolvedAt && <Badge color="green">Resolved {fmtDate(e.resolvedAt, false)}</Badge>}
                      {e.route && <code className="break-all rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs">{e.route}</code>}
                    </div>
                    <p className="mt-1.5 break-words font-medium">{e.message}</p>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
                      <span>
                        <span className="font-semibold tabular-nums text-foreground">{nf.format(e.count)}</span> event{e.count === 1 ? "" : "s"}
                      </span>
                      <span title={fmtDate(e.lastSeenAt)}>Last seen {relTime(e.lastSeenAt, now)}</span>
                      <span title={fmtDate(e.firstSeenAt)}>First seen {relTime(e.firstSeenAt, now)}</span>
                    </div>
                  </div>
                  {!e.resolvedAt && <ResolveButton id={e.id} />}
                </div>

                {(e.stack || meta) && (
                  <details className="group mt-2">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                      <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
                      {e.stack && meta ? "Stack trace & context" : e.stack ? "Stack trace" : "Context"}
                    </summary>
                    <div className="mt-2 space-y-2">
                      {e.stack && (
                        <pre className="max-h-80 overflow-auto rounded-lg bg-black/[0.04] p-3 font-mono text-[11px] leading-relaxed">{e.stack}</pre>
                      )}
                      {meta && (
                        <div>
                          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Last occurrence</div>
                          <pre className="max-h-60 overflow-auto rounded-lg bg-black/[0.04] p-3 font-mono text-[11px] leading-relaxed">{meta}</pre>
                        </div>
                      )}
                      <div className="font-mono text-[10px] text-muted">fingerprint {e.fingerprint}</div>
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {data.items.length >= 200 && <p className="mt-3 text-xs text-muted">Showing the 200 most recent groups.</p>}
    </div>
  );
}
