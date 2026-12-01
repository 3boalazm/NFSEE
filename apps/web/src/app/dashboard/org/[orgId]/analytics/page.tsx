import { BarList, SeriesChart } from "@/components/dashboard/Charts";
import { Badge, Panel, Stat } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { authedApi } from "@/lib/api.server";
import { MetricNote, MetricTiles, RangeTabs } from "../../../analytics/_components/AnalyticsParts";
import { ctaItems, parseDays, pct, rangeQuery, SERIES_COLORS, sourceItems } from "../../../analytics/_components/range";
import { getAdminOrg } from "../_lib/server";
import type { TeamAnalytics } from "../_lib/types";

export default async function OrgAnalyticsPage(props: PageProps<"/dashboard/org/[orgId]/analytics">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  const { t, locale } = await getI18n();
  const sp = await props.searchParams;
  const days = parseDays(sp.days);
  const data = await authedApi<TeamAnalytics>(`/analytics/team?organizationId=${encodeURIComponent(org.id)}&${rangeQuery(days)}`);
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const maxViews = Math.max(1, ...data.members.map((m) => m.views));
  const totalContacts = data.members.reduce((s, m) => s + m.contacts, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t.org.analytics}</h2>
        <RangeTabs basePath={`/dashboard/org/${org.id}/analytics`} days={days} t={t} />
      </div>

      <MetricNote t={t} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={t.org.activeCards} value={nf.format(data.activeCards)} />
        <Stat label={t.org.totalMembers} value={nf.format(data.members.length)} />
        <Stat label={locale === "ar" ? "جهات اتصال جديدة" : "New contacts"} value={nf.format(totalContacts)} />
      </div>

      <MetricTiles totals={data.totals} t={t} locale={locale} />

      <Panel title={t.analytics.overTime}>
        <SeriesChart
          data={data.series}
          series={[
            { key: "views", label: t.analytics.views, color: SERIES_COLORS.views },
            { key: "opens", label: t.analytics.opens, color: SERIES_COLORS.opens },
            { key: "exchanges", label: t.analytics.exchanges, color: SERIES_COLORS.exchanges },
          ]}
        />
      </Panel>

      <Panel title={t.org.perMember} className="overflow-hidden">
        {data.members.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t.common.noResults}</p>
        ) : (
          <div className="-mx-5 -my-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-border text-xs text-muted">
                <tr>
                  <th className="px-5 py-2.5 text-start font-medium">{t.org.member}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{t.overview.cardOpens}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{t.analytics.views}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{t.overview.exchanges}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{t.analytics.exchangeRate}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{t.analytics.ctaClicks}</th>
                  <th className="px-5 py-2.5 text-end font-medium">{t.nav.contacts}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.members.map((m) => (
                  <tr key={m.userId}>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">{m.name}</span>
                        {m.role === "ADMIN" && <Badge color="violet">{t.org.roles.ADMIN}</Badge>}
                      </div>
                      <div className="ltr max-w-60 truncate text-start text-xs text-muted">{m.email}</div>
                      {!m.profile && (
                        <div className="text-xs text-muted">{locale === "ar" ? "لا يوجد بروفايل للشركة" : "No organization profile"}</div>
                      )}
                      <div className="mt-1.5 h-1 w-full max-w-40 overflow-hidden rounded-full bg-black/[0.05]" aria-hidden>
                        <div className="h-full rounded-full" style={{ width: `${(m.views / maxViews) * 100}%`, background: SERIES_COLORS.views }} />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">{nf.format(m.cardOpens)}</td>
                    <td className="px-3 py-3 text-end font-semibold tabular-nums">{nf.format(m.views)}</td>
                    <td className="px-3 py-3 text-end tabular-nums">{nf.format(m.exchanges)}</td>
                    <td className="px-3 py-3 text-end tabular-nums">{pct(m.exchangeRate, locale)}</td>
                    <td className="px-3 py-3 text-end tabular-nums">{nf.format(m.ctaClicks)}</td>
                    <td className="px-5 py-3 text-end tabular-nums">{nf.format(m.contacts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t.analytics.topCtas}>
          <BarList items={ctaItems(data.ctas, locale)} color={SERIES_COLORS.opens} />
        </Panel>
        <Panel title={t.analytics.bySource}>
          <BarList items={sourceItems(data.viewsBySource, locale)} />
        </Panel>
      </div>
    </div>
  );
}
