// Helpers shared by admin server pages and client components (no "use client", no server-only imports).

export type BadgeColor = "green" | "amber" | "red" | "blue" | "violet" | "gray";

export const CARD_STATUSES = ["UNASSIGNED", "PENDING_ACTIVATION", "ACTIVE", "SUSPENDED", "RETIRED"] as const;
export const CHIP_TYPES = ["NTAG213", "NTAG215", "NTAG216"] as const;
export const CARD_TYPES = ["PVC_STANDARD", "METAL"] as const;
export const PRIVACY_STATUSES = ["OPEN", "RESOLVED", "REJECTED"] as const;
export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "IN_PRODUCTION", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export const PAYMENT_STATUSES = ["UNPAID", "PAID", "REFUNDED"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type PaymentMethod = "CASH_ON_DELIVERY" | "INSTAPAY" | "BANK_TRANSFER" | "ONLINE";

export interface AdminOrder {
  id: string;
  number: string;
  cardType: string;
  materialName: { en: string; ar: string } | null;
  quantity: number;
  /** Money values are in piastres (1/100 EGP). */
  unitPrice: number;
  shipping: number;
  total: number;
  currency: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string | null;
  shipName: string;
  shipPhone: string;
  shipCity: string;
  shipAddress: string;
  customerNote: string | null;
  logoUrl: string | null;
  logoName: string | null;
  logoType: string | null;
  adminNote: string | null;
  carrier: string | null;
  trackingRef: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  allocatedCards: number;
  user: { id: string; email: string; name: string | null; locale: string };
  organization: { id: string; name: string } | null;
}

export interface AdminOrderCard {
  id: string;
  serial: string;
  status: string;
  type: string;
  chip: string;
  nfcUrl: string;
  qrUrl: string;
}

export interface AdminOrderDetail extends AdminOrder {
  cards: AdminOrderCard[];
  /** Matching unclaimed stock that could still be allocated to this order. */
  inventoryAvailable: number;
  /** allocated cards that came from a batch made for this order */
  dedicatedCards: number;
  allowedTransitions: OrderStatus[];
}

export interface AdminOrderList {
  items: AdminOrder[];
  total: number;
  page: number;
  pageSize: number;
  counts: Partial<Record<OrderStatus, number>>;
}

export interface ErrorEvent {
  id: string;
  fingerprint: string;
  source: "api" | "web" | "browser";
  message: string;
  stack: string | null;
  route: string | null;
  count: number;
  lastMeta: unknown;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
}

export interface PrivacyResolution {
  contacts?: number;
  exchanges?: number;
  consents?: number;
  owners?: number;
  note?: string | null;
}

export interface PrivacyRequest {
  id: string;
  type: "DELETE" | "CORRECT";
  email: string;
  phone: string | null;
  message: string | null;
  status: (typeof PRIVACY_STATUSES)[number];
  verifiedAt: string | null;
  resolution: PrivacyResolution | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface PrivacyPreview {
  request: PrivacyRequest;
  contacts: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    createdAt: string;
    deletedAt: string | null;
    owner: { email: string };
    organization: { name: string } | null;
  }[];
  consents: number;
  exchanges: number;
}

/** Orders that still need work from us (not delivered or cancelled). */
export const OPEN_ORDER_STATUSES: OrderStatus[] = ["PENDING", "CONFIRMED", "IN_PRODUCTION", "SHIPPED"];

export const ORDER_STATUS_COLOR: Record<OrderStatus, BadgeColor> = {
  PENDING: "amber",
  CONFIRMED: "blue",
  IN_PRODUCTION: "violet",
  SHIPPED: "blue",
  DELIVERED: "green",
  CANCELLED: "gray",
};

export const PAYMENT_STATUS_COLOR: Record<PaymentStatus, BadgeColor> = {
  UNPAID: "amber",
  PAID: "green",
  REFUNDED: "gray",
};

const MONEY = new Map<string, Intl.NumberFormat>();

/** Formats an amount stored in minor units (piastres for EGP). */
export function fmtMoney(minor: number, currency = "EGP"): string {
  let f = MONEY.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-US", { style: "currency", currency });
    } catch {
      f = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    MONEY.set(currency, f);
  }
  return f.format(minor / 100);
}

/** "3 min ago" relative to an explicit `now` so server and client output match. */
export function relTime(iso: string | null | undefined, now: number): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const s = Math.round((now - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo} month${mo === 1 ? "" : "s"} ago`;
  const y = Math.round(d / 365);
  return `${y} year${y === 1 ? "" : "s"} ago`;
}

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

const LABELS: Record<string, string> = {
  PVC_STANDARD: "PVC standard",
  METAL: "Metal",
  SECURE: "Secure (NTAG 424)",
  CASH_ON_DELIVERY: "Cash on delivery",
  INSTAPAY: "InstaPay",
};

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

/**
 * Wall-clock time for a server render. Server components render once per request, so reading the
 * clock here is deterministic for that response (pass the value down instead of re-reading it).
 */
export function requestTime(): number {
  return Date.now();
}

/** Material name for admin screens (English, falling back to Arabic, then the stock type). */
export function materialOf(o: { materialName: { en: string; ar: string } | null; cardType: string }): string {
  return o.materialName?.en || o.materialName?.ar || humanize(o.cardType);
}

/** Material from the admin catalog (GET /admin/settings/orders → materials). */
export interface MaterialOption {
  id: string;
  nameEn: string;
  nameAr: string;
  enabled: boolean;
}
