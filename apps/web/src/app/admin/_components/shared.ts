// Helpers shared by admin server pages and client components (no "use client", no server-only imports).

export type BadgeColor = "green" | "amber" | "red" | "blue" | "violet" | "gray";

export const CARD_STATUSES = ["UNASSIGNED", "PENDING_ACTIVATION", "ACTIVE", "SUSPENDED", "RETIRED"] as const;
export const CHIP_TYPES = ["NTAG213", "NTAG215", "NTAG216"] as const;
export const CARD_TYPES = ["PVC_STANDARD", "METAL"] as const;
export const PRIVACY_STATUSES = ["OPEN", "RESOLVED", "REJECTED"] as const;

/** Local copy so server components never "dot into" a client module export. */
export const STATUS_COLOR: Record<string, BadgeColor> = {
  // cards
  ACTIVE: "green",
  PENDING_ACTIVATION: "amber",
  SUSPENDED: "red",
  RETIRED: "gray",
  UNASSIGNED: "gray",
  // privacy requests
  OPEN: "amber",
  RESOLVED: "green",
  REJECTED: "gray",
};

const LABELS: Record<string, string> = { PVC_STANDARD: "PVC standard", METAL: "Metal", SECURE: "Secure (NTAG 424)" };

export function humanize(s: string | null | undefined): string {
  if (!s) return "—";
  if (LABELS[s]) return LABELS[s];
  const t = s.replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const DATE_ONLY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** UTC-pinned so server render and client hydration always agree. */
export function fmtDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return withTime ? `${DATE_TIME.format(d)} UTC` : DATE_ONLY.format(d);
}

export const nf = new Intl.NumberFormat("en-US");

type SP = Record<string, string | string[] | undefined>;

/** First value of a search param, trimmed; undefined when empty. */
export function param(sp: SP, key: string): string | undefined {
  const v = sp[key];
  const s = (Array.isArray(v) ? v[0] : v)?.trim();
  return s ? s : undefined;
}

export function pageParam(sp: SP): number {
  const n = Number(param(sp, "page"));
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Builds "?a=1&b=2" from defined, non-empty values (or "" when nothing is set). */
export function qs(params: Record<string, string | number | null | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  }
  const s = u.toString();
  return s ? `?${s}` : "";
}

export interface OrgOption {
  id: string;
  name: string;
}

/** Pill-style tab link classes. */
export function cnTab(active: boolean): string {
  return `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
    active ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5"
  }`;
}
