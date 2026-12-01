import { AlertTriangle, CalendarClock, CreditCard, UserPlus } from "lucide-react";
import Link from "next/link";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { CONTACT_STATUS_COLOR } from "@/components/ui/status";
import { getI18n } from "@/i18n/server";
import { authedApi } from "@/lib/api.server";
import type { ContactSource, ContactStatus, Me } from "@/lib/types";

interface Overview {
  cards: Partial<Record<string, number>>;
  contacts: { total: number; newThisWeek: number; withNextAction: number };
  last30: { cardOpens: number; profileViews: number; exchanges: number; contactSaves: number; ctaClicks: number };
  followUpsDue: { id: string; fullName: string; company: string | null; followUpAt: string; status: ContactStatus }[];
  recentContacts: { id: string; fullName: string; company: string | null; position: string | null; source: ContactSource; status: ContactStatus; createdAt: string }[];
}

export default async function OverviewPage() {
  const { t, locale } = await getI18n();
  const [me, o] = await Promise.all([authedApi<Me>("/me"), authedApi<Overview>("/me/overview")]);
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const df = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" });
  const draft = me.profiles.find((p) => !p.organizationId && p.status === "DRAFT");
  const hasCard = Object.values(o.cards).some(Boolean);
  const nextActionPct = o.contacts.total ? Math.round((o.contacts.withNextAction / o.contacts.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title={`${t.overview.hello}${me.name ? `, ${me.name.split(" ")[0]}` : ""}`} subtitle={t.overview.last30} />

      {draft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4" /> {t.overview.draftWarning}</span>
          <Link href="/dashboard/profile" className="font-semibold underline">{t.overview.publishNow}</Link>
        </div>
      )}
      {!hasCard && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <span className="flex items-center gap-2"><CreditCard className="size-4" /> {t.overview.noCard}</span>
          <Link href="/dashboard/cards" className="font-semibold underline">{t.cards.claim}</Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.overview.cardOpens} value={nf.format(o.last30.cardOpens)} />
        <Stat label={t.overview.profileViews} value={nf.format(o.last30.profileViews)} />
        <Stat label={t.overview.exchanges} value={nf.format(o.last30.exchanges)} />
        <Stat
          label={t.nav.contacts}
          value={nf.format(o.contacts.total)}
          sub={`+${nf.format(o.contacts.newThisWeek)} ${t.overview.newThisWeek} · ${nextActionPct}% ${t.overview.withNextAction}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface">
          <div className="flex items-center gap-2 border-b border-border px-5 py-3.5 font-semibold">
            <CalendarClock className="size-4" /> {t.overview.followUps}
          </div>
          {o.followUpsDue.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">{t.overview.noFollowUps}</p>
          ) : (
            <ul className="divide-y divide-border">
              {o.followUpsDue.map((c) => {
                const overdue = new Date(c.followUpAt) < new Date(new Date().setHours(0, 0, 0, 0));
                return (
                  <li key={c.id}>
                    <Link href={`/dashboard/contacts/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-black/[0.02]">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{c.fullName}</div>
                        <div className="truncate text-xs text-muted">{c.company ?? "—"}</div>
                      </div>
                      <span className={`text-xs font-medium ${overdue ? "text-red-600" : "text-amber-700"}`}>{df.format(new Date(c.followUpAt))}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <span className="flex items-center gap-2 font-semibold"><UserPlus className="size-4" /> {t.overview.recent}</span>
            <Link href="/dashboard/contacts" className="text-sm text-muted hover:underline">{t.common.view}</Link>
          </div>
          {o.recentContacts.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">{t.overview.noContacts}</p>
          ) : (
            <ul className="divide-y divide-border">
              {o.recentContacts.map((c) => (
                <li key={c.id}>
                  <Link href={`/dashboard/contacts/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-black/[0.02]">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{c.fullName}</div>
                      <div className="truncate text-xs text-muted">
                        {[c.position, c.company].filter(Boolean).join(" · ") || "—"} · {t.contacts.sourceLabels[c.source]}
                      </div>
                    </div>
                    <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
