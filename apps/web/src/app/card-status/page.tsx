import { CreditCard } from "lucide-react";
import Link from "next/link";
import { getI18n } from "@/i18n/server";

const KNOWN = ["INACTIVE", "NOT_ACTIVATED", "PROFILE_UNAVAILABLE", "NOT_FOUND"] as const;

export const metadata = { title: "Card", robots: { index: false } };

export default async function CardStatusPage(props: PageProps<"/card-status">) {
  const { t } = await getI18n();
  const sp = await props.searchParams;
  const raw = typeof sp.status === "string" ? sp.status : "NOT_FOUND";
  const status = (KNOWN as readonly string[]).includes(raw) ? (raw as (typeof KNOWN)[number]) : "NOT_FOUND";
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 text-center">
        <CreditCard className="mx-auto mb-4 size-10 text-muted" />
        <h1 className="text-lg font-semibold">{t.cardStatus[status]}</h1>
        <p className="mt-2 text-sm text-muted">{t.cardStatus[`${status}d`]}</p>
        {status === "NOT_ACTIVATED" && (
          <Link href="/dashboard/cards" className="mt-6 inline-flex h-10 items-center rounded-lg bg-foreground px-4 text-sm font-medium text-white">
            {t.cardStatus.activate}
          </Link>
        )}
      </div>
    </main>
  );
}
