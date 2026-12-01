import { BarList, SeriesChart } from "@/components/dashboard/Charts";
import { PageHeader, Panel } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { ApiError, authedApi } from "@/lib/api.server";
import type { AnalyticsSummary, Profile } from "@/lib/types";
import { MetricNote, MetricTiles, RangeTabs } from "./_components/AnalyticsParts";
import { ProfileSelect } from "./_components/ProfileSelect";
import { ctaItems, parseDays, rangeQuery, SERIES_COLORS, sourceItems } from "./_components/range";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage(props: PageProps<"/dashboard/analytics">) {
  const sp = await props.searchParams;
  const { t, locale } = await getI18n();
  const days = parseDays(sp.days);
  const profiles = await authedApi<Profile[]>("/profiles");
  const requested = typeof sp.profile === "string" ? sp.profile : "";
  const profileId = profiles.some((p) => p.id === requested) ? requested : "";

  let data: AnalyticsSummary;
  try {
    data = await authedApi<AnalyticsSummary>(
      `/analytics/overview?${rangeQuery(days)}${profileId ? `&profileId=${encodeURIComponent(profileId)}` : ""}`,
    );
  } catch (e) {
    if (!(e instanceof ApiError) || !profileId) throw e;
    data = await authedApi<AnalyticsSummary>(`/analytics/overview?${rangeQuery(days)}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.analytics.title}
        actions={
          <>
            {profiles.length > 1 && (
              <ProfileSelect
                current={profileId}
                days={days}
                profiles={profiles.map((p) => ({ id: p.id, displayName: p.displayName, organizationName: p.organization?.name ?? null }))}
              />
            )}
            <RangeTabs basePath="/dashboard/analytics" days={days} params={{ profile: profileId || undefined }} t={t} />
          </>
        }
      />

      <MetricNote t={t} />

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

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t.analytics.bySource}>
          <BarList items={sourceItems(data.viewsBySource, locale)} />
        </Panel>
        <Panel title={t.analytics.topCtas}>
          <BarList items={ctaItems(data.ctas, locale)} color={SERIES_COLORS.opens} />
        </Panel>
      </div>
    </div>
  );
}
