"use client";

import { useState } from "react";
import { formatDate, formatNumber, useI18n } from "@/i18n/client";

/** Lightweight dependency-free charts for analytics. */

export function SeriesChart({
  data,
  series,
  height = 180,
}: {
  data: { date: string; [k: string]: number | string }[];
  series: { key: string; label: string; color: string }[];
  height?: number;
}) {
  const { locale } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  const w = 100 / Math.max(1, data.length);
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
            {h && <strong className="text-foreground tabular-nums">{formatNumber(Number(h[s.key]) || 0, locale)}</strong>}
          </span>
        ))}
        {h && <span className="ms-auto">{formatDate(h.date, locale, { day: "numeric", month: "short" })}</span>}
      </div>
      <div className="relative" style={{ height }} dir="ltr" onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-0 flex items-end">
          {data.map((d, i) => (
            <div
              key={d.date}
              className="flex h-full items-end justify-center gap-px"
              style={{ width: `${w}%` }}
              onMouseEnter={() => setHover(i)}
            >
              {series.map((s) => (
                <div
                  key={s.key}
                  className="rounded-t-sm transition-opacity"
                  style={{
                    width: `${Math.max(2, 70 / series.length)}%`,
                    height: `${((Number(d[s.key]) || 0) / max) * 100}%`,
                    minHeight: Number(d[s.key]) ? 2 : 0,
                    background: s.color,
                    opacity: hover === null || hover === i ? 1 : 0.35,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted" dir="ltr">
        <span>{data[0] && formatDate(data[0].date, locale, { day: "numeric", month: "short" })}</span>
        <span>{data.at(-1) && formatDate(data.at(-1)!.date, locale, { day: "numeric", month: "short" })}</span>
      </div>
    </div>
  );
}

export function BarList({ items, color = "#4f46e5" }: { items: { label: string; value: number }[]; color?: string }) {
  const { locale } = useI18n();
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">—</p>;
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.label}>
          <div className="mb-1 flex justify-between text-sm">
            <span>{i.label}</span>
            <span className="tabular-nums text-muted">{formatNumber(i.value, locale)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-black/[0.05]">
            <div className="h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
