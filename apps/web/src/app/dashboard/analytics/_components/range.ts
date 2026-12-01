import type { Locale } from "@/lib/types";

/** Shared helpers for the personal and team analytics pages (safe on server and client). */

export const RANGE_OPTIONS = [7, 30, 90] as const;
export type RangeDays = (typeof RANGE_OPTIONS)[number];

export function parseDays(v: string | string[] | undefined): RangeDays {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (RANGE_OPTIONS as readonly number[]).includes(n) ? (n as RangeDays) : 30;
}

/** `from`/`to` ISO query string covering the last `days` days (today included). */
export function rangeQuery(days: number): string {
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  from.setHours(0, 0, 0, 0);
  return `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
}

export const SERIES_COLORS = { views: "#4f46e5", opens: "#0d9488", exchanges: "#f59e0b" };

const SOURCE_LABELS: Record<string, { en: string; ar: string }> = {
  NFC: { en: "NFC link", ar: "رابط NFC" },
  QR: { en: "QR code", ar: "رمز QR" },
  LINK: { en: "Shared link", ar: "رابط مشارَك" },
  DIRECT: { en: "Direct", ar: "مباشر" },
};

const CTA_LABELS: Record<string, { en: string; ar: string }> = {
  WHATSAPP: { en: "WhatsApp", ar: "واتساب" },
  CALL: { en: "Call", ar: "اتصال" },
  EMAIL: { en: "Email", ar: "بريد إلكتروني" },
  WEBSITE: { en: "Website", ar: "الموقع الإلكتروني" },
  BOOKING: { en: "Booking", ar: "حجز موعد" },
  LINKEDIN: { en: "LinkedIn", ar: "LinkedIn" },
  INSTAGRAM: { en: "Instagram", ar: "Instagram" },
  FACEBOOK: { en: "Facebook", ar: "Facebook" },
  X: { en: "X", ar: "X" },
  TIKTOK: { en: "TikTok", ar: "TikTok" },
  YOUTUBE: { en: "YouTube", ar: "YouTube" },
  GITHUB: { en: "GitHub", ar: "GitHub" },
  BEHANCE: { en: "Behance", ar: "Behance" },
  PORTFOLIO: { en: "Portfolio", ar: "أعمالي" },
  VIDEO: { en: "Video", ar: "فيديو" },
  FILE: { en: "File", ar: "ملف" },
  LOCATION: { en: "Location", ar: "الموقع" },
  CUSTOM: { en: "Custom link", ar: "رابط مخصص" },
  OTHER: { en: "Other", ar: "أخرى" },
};

export function sourceItems(viewsBySource: Record<string, number>, locale: Locale) {
  return Object.entries(viewsBySource)
    .map(([k, value]) => ({ label: SOURCE_LABELS[k]?.[locale] ?? k, value }))
    .sort((a, b) => b.value - a.value);
}

export function ctaItems(ctas: Record<string, number>, locale: Locale) {
  return Object.entries(ctas)
    .map(([k, value]) => ({ label: CTA_LABELS[k]?.[locale] ?? k, value }))
    .sort((a, b) => b.value - a.value);
}

export function pct(rate: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "percent", maximumFractionDigits: 1 }).format(rate);
}
