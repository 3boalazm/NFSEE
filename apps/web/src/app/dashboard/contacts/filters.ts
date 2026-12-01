import type { ContactSource, ContactStatus } from "@/lib/types";

export const STATUSES: ContactStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "FOLLOW_UP", "ARCHIVED"];
export const SOURCES: ContactSource[] = ["NFC_EXCHANGE", "QR_EXCHANGE", "LINK_EXCHANGE", "MANUAL", "IMPORT"];
export const FOLLOW_UPS = ["due", "upcoming", "none"] as const;
export const SORTS = ["newest", "oldest", "name", "followUp"] as const;
export const PAGE_SIZE = 25;

export interface ContactFilters {
  q: string;
  status: ContactStatus | "";
  source: ContactSource | "";
  tag: string;
  followUp: (typeof FOLLOW_UPS)[number] | "";
  sort: (typeof SORTS)[number];
  page: number;
}

type RawParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function pick<T extends string>(v: string, allowed: readonly T[]): T | "" {
  return (allowed as readonly string[]).includes(v) ? (v as T) : "";
}

/** Reads and sanitises the URL query so bad values never reach the API (which would 400). */
export function parseFilters(sp: RawParams): ContactFilters {
  const page = Number.parseInt(one(sp.page), 10);
  return {
    q: one(sp.q).slice(0, 100),
    status: pick(one(sp.status), STATUSES),
    source: pick(one(sp.source), SOURCES),
    tag: one(sp.tag).slice(0, 30),
    followUp: pick(one(sp.followUp), FOLLOW_UPS),
    sort: pick(one(sp.sort), SORTS) || "newest",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Query string for the URL / API. Defaults are omitted to keep shareable links short. */
export function filtersToQuery(f: ContactFilters, opts: { withPage?: boolean } = {}) {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.status) p.set("status", f.status);
  if (f.source) p.set("source", f.source);
  if (f.tag) p.set("tag", f.tag);
  if (f.followUp) p.set("followUp", f.followUp);
  if (f.sort !== "newest") p.set("sort", f.sort);
  if (opts.withPage !== false && f.page > 1) p.set("page", String(f.page));
  return p.toString();
}
