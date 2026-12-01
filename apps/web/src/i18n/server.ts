import "server-only";
import { cookies, headers } from "next/headers";
import { dictionaries } from "./dictionaries";
import type { Locale } from "@/lib/types";

export const LOCALE_COOKIE = "nfsee_locale";

export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (c === "ar" || c === "en") return c;
  const accept = (await headers()).get("accept-language") ?? "";
  return /^ar\b/i.test(accept) ? "ar" : "en";
}

export async function getI18n() {
  const locale = await getLocale();
  return { locale, t: dictionaries[locale], dir: locale === "ar" ? ("rtl" as const) : ("ltr" as const) };
}
