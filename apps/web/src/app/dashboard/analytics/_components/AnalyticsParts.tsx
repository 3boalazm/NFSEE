import { Info } from "lucide-react";
import Link from "next/link";
import { Stat } from "@/components/ui";
import type { Dictionary } from "@/i18n/dictionaries";
import type { AnalyticsSummary, Locale } from "@/lib/types";
import { pct, RANGE_OPTIONS } from "./range";

/** 7 / 30 / 90 day switcher. Plain links so the range lives in the URL. */
export function RangeTabs({
  basePath,
  days,
  params = {},
  t,
}: {
  basePath: string;
  days: number;
  params?: Record<string, string | undefined>;
  t: Dictionary;
}) {
  const label: Record<number, string> = { 7: t.analytics.d7, 30: t.analytics.d30, 90: t.analytics.d90 };
  return (
    <div role="group" aria-label={t.analytics.range} className="inline-flex rounded-lg border border-border bg-surface p-0.5">
      {RANGE_OPTIONS.map((d) => {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
        qs.set("days", String(d));
        const active = d === days;
        return (
          <Link
            key={d}
            href={`${basePath}?${qs.toString()}`}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              active ? "bg-foreground text-white" : "text-foreground/70 hover:bg-black/5"
            }`}
          >
            {label[d]}
          </Link>
        );
      })}
    </div>
  );
}

/** The honest metric definition — a product requirement, always shown next to the numbers. */
export function MetricNote({ t }: { t: Dictionary }) {
  return (
    <p className="flex gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
      <Info className="mt-0.5 size-4 shrink-0" />
      <span>{t.analytics.note}</span>
    </p>
  );
}

export function MetricTiles({ totals, t, locale }: { totals: AnalyticsSummary["totals"]; t: Dictionary; locale: Locale }) {
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const tiles: { label: string; value: string }[] = [
    { label: t.analytics.nfcOpens, value: nf.format(totals.nfcOpens) },
    { label: t.analytics.qrOpens, value: nf.format(totals.qrOpens) },
    { label: t.analytics.profileViews, value: nf.format(totals.profileViews) },
    { label: t.analytics.uniqueVisitors, value: nf.format(totals.uniqueVisitors) },
    { label: t.analytics.contactSaves, value: nf.format(totals.contactSaves) },
    { label: t.analytics.exchangeStarts, value: nf.format(totals.exchangeStarts) },
    { label: t.analytics.exchanges, value: nf.format(totals.exchanges) },
    { label: t.analytics.ctaClicks, value: nf.format(totals.ctaClicks) },
    { label: locale === "ar" ? "مشاركات البروفايل" : "Profile shares", value: nf.format(totals.shares) },
    { label: t.analytics.exchangeRate, value: pct(totals.exchangeRate, locale) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((x) => (
        <Stat key={x.label} label={x.label} value={x.value} />
      ))}
    </div>
  );
}
