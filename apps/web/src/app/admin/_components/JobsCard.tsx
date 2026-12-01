"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { nf } from "./shared";

const JOBS = [
  {
    key: "follow-ups",
    label: "Run follow-up reminders",
    description: "Emails each user a digest of contacts whose follow-up date is due.",
  },
  {
    key: "retention",
    label: "Run retention clean-up",
    description: "Deletes or anonymizes data past its retention period (old analytics, trashed contacts, expired sessions, stale errors…).",
  },
] as const;
type JobKey = (typeof JOBS)[number]["key"];

/** "analyticsEventsDeleted" → "Analytics events deleted" */
function label(key: string): string {
  const s = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function JobsCard() {
  const [busy, setBusy] = useState<JobKey | null>(null);
  const [results, setResults] = useState<Partial<Record<JobKey, { at: string; data: Record<string, unknown> }>>>({});
  const [error, setError] = useState<string | null>(null);

  async function run(job: JobKey) {
    setBusy(job);
    setError(null);
    try {
      const data = await api<Record<string, unknown>>(`/admin/jobs/${job}/run`, { method: "POST" });
      const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      setResults((r) => ({ ...r, [job]: { at, data: data ?? {} } }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-surface">
      <div className="border-b border-border px-5 py-3.5">
        <h2 className="font-semibold">Scheduled jobs</h2>
        <p className="mt-0.5 text-sm text-muted">
          A daily job runs at 06:00 UTC: it sends follow-up reminder emails, then runs the data retention clean-up. Run either part now if
          you need to.
        </p>
      </div>
      <div className="grid divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        {JOBS.map((j) => {
          const r = results[j.key];
          return (
            <div key={j.key} className="space-y-3 p-5">
              <p className="text-sm text-muted">{j.description}</p>
              <Button variant="secondary" size="sm" loading={busy === j.key} disabled={!!busy && busy !== j.key} onClick={() => run(j.key)}>
                {busy !== j.key && <Play className="size-3.5" />} {j.label}
              </Button>
              {r && (
                <div className="rounded-lg border border-border bg-black/[0.02] px-3 py-2">
                  <div className="mb-1 text-[11px] font-medium text-emerald-700">Done at {r.at}</div>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-xs">
                    {Object.entries(r.data).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-muted">{label(k)}</dt>
                        <dd className="text-right tabular-nums">{typeof v === "number" ? nf.format(v) : JSON.stringify(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && (
        <div className="border-t border-border px-5 py-3">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </section>
  );
}
