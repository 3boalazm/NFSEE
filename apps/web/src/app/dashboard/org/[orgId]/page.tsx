import Link from "next/link";
import { Badge, Panel, Stat } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { authedApi } from "@/lib/api.server";
import { pct, rangeQuery } from "../../analytics/_components/range";
import { getAdminOrg } from "./_lib/server";
import type { TeamAnalytics } from "./_lib/types";

export default async function OrgOverviewPage(props: PageProps<"/dashboard/org/[orgId]">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  const { t, locale } = await getI18n();
  const team = await authedApi<TeamAnalytics>(`/analytics/team?organizationId=${encodeURIComponent(org.id)}&${rangeQuery(30)}`);
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const top = team.members.slice(0, 5);
  const base = `/dashboard/org/${org.id}`;
  const last30 = t.overview.last30;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t.org.totalMembers} value={nf.format(org._count.memberships)} />
        <Stat label={t.org.activeCards} value={nf.format(team.activeCards)} sub={`${nf.format(org._count.cards)} ${locale === "ar" ? "إجمالي" : "total"}`} />
        <Stat label={t.org.totalContacts} value={nf.format(org._count.contacts)} />
        <Stat label={t.analytics.profileViews} value={nf.format(team.totals.profileViews)} sub={last30} />
        <Stat
          label={t.analytics.exchanges}
          value={nf.format(team.totals.exchanges)}
          sub={`${last30} · ${pct(team.totals.exchangeRate, locale)}`}
        />
      </div>

      <Panel
        title={locale === "ar" ? "الأكثر نشاطًا" : "Top members"}
        action={
          <Link href={`${base}/analytics`} className="text-sm text-muted hover:underline">
            {t.org.analytics}
          </Link>
        }
        className="overflow-hidden"
      >
        {top.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t.common.noResults}</p>
        ) : (
          <ul className="-mx-5 -my-5 divide-y divide-border">
            {top.map((m, i) => (
              <li key={m.userId} className="flex items-center gap-3 px-5 py-3">
                <span className="w-5 shrink-0 text-center text-sm font-semibold text-muted tabular-nums">{nf.format(i + 1)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{m.name}</span>
                    {m.role === "ADMIN" && <Badge color="violet">{t.org.roles.ADMIN}</Badge>}
                  </div>
                  <div className="ltr truncate text-xs text-muted">{m.email}</div>
                </div>
                <div className="grid shrink-0 grid-cols-3 gap-3 text-end text-xs sm:gap-6">
                  <div>
                    <div className="font-semibold tabular-nums text-sm">{nf.format(m.views)}</div>
                    <div className="text-muted">{t.analytics.views}</div>
                  </div>
                  <div>
                    <div className="font-semibold tabular-nums text-sm">{nf.format(m.exchanges)}</div>
                    <div className="text-muted">{t.overview.exchanges}</div>
                  </div>
                  <div>
                    <div className="font-semibold tabular-nums text-sm">{nf.format(m.contacts)}</div>
                    <div className="text-muted">{t.nav.contacts}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { href: `${base}/members`, label: t.org.invite },
          { href: `${base}/cards`, label: t.org.claimCard },
          { href: `${base}/settings`, label: t.org.settings },
        ].map((a) => (
          <Link key={a.href} href={a.href} className="rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium hover:bg-black/[0.02]">
            {a.label} <span className="text-muted rtl:inline-block rtl:rotate-180">→</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
