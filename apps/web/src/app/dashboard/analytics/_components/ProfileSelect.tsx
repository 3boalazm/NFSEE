"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui";
import { useI18n } from "@/i18n/client";

export function ProfileSelect({
  profiles,
  current,
  days,
}: {
  profiles: { id: string; displayName: string; organizationName: string | null }[];
  current: string;
  days: number;
}) {
  const { locale } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Select
      aria-label={locale === "ar" ? "البروفايل" : "Profile"}
      value={current}
      disabled={pending}
      className="max-w-full"
      onChange={(e) => {
        const qs = new URLSearchParams({ days: String(days) });
        if (e.target.value) qs.set("profile", e.target.value);
        start(() => router.push(`/dashboard/analytics?${qs.toString()}`, { scroll: false }));
      }}
    >
      <option value="">{locale === "ar" ? "كل البروفايلات" : "All profiles"}</option>
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>
          {`${p.displayName} · ${p.organizationName ?? (locale === "ar" ? "شخصي" : "Personal")}`}
        </option>
      ))}
    </Select>
  );
}
