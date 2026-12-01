"use client";

import { createContext, useContext } from "react";
import { dictionaries, type Dictionary } from "./dictionaries";
import type { Locale } from "@/lib/types";

const I18nContext = createContext<{ locale: Locale; t: Dictionary }>({ locale: "en", t: dictionaries.en });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ locale, t: dictionaries[locale] }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function setLocaleCookie(locale: Locale) {
  document.cookie = `nfsee_locale=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function formatDate(d: string | Date | null | undefined, locale: Locale, opts?: Intl.DateTimeFormatOptions) {
  if (!d) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", opts ?? { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(d),
  );
}

export function formatNumber(n: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(n);
}

/** Amounts from the API are in the smallest unit (piastres for EGP). */
export function formatMoney(minor: number, currency: string, locale: Locale) {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}
