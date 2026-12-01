"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { setLocaleCookie, useI18n } from "@/i18n/client";
import { api } from "@/lib/api.client";

export function LocaleSwitch({ persist = false, className = "" }: { persist?: boolean; className?: string }) {
  const { locale } = useI18n();
  const router = useRouter();
  const next = locale === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm hover:bg-black/5 ${className}`}
      onClick={async () => {
        setLocaleCookie(next);
        if (persist) await api("/me", { method: "PATCH", body: { locale: next } }).catch(() => {});
        router.refresh();
      }}
    >
      <Languages className="size-4" />
      {next === "ar" ? "العربية" : "English"}
    </button>
  );
}
