import Link from "next/link";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { authedApi, serverApi } from "@/lib/api.server";
import { JobsCard } from "./_components/JobsCard";
import { type AdminOrderList, CARD_STATUSES, humanize, nf, OPEN_ORDER_STATUSES, STATUS_COLOR } from "./_components/shared";

// The layout's title template only applies to child segments, not to this page.
export const metadata = { title: { absolute: "Overview · NFSEE Admin" } };

interface AdminOverview {
  users: number;
  organizations: number;
  cards: { total: number } & Partial<Record<(typeof CARD_STATUSES)[number], number>>;
  activationRate: number;
  contacts: number;
  exchanges30: number;
  cardOpens30: number;
  openPrivacyRequests: number;
}

const BAR: Record<string, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  gray: "bg-gray-400",
};

export default async function AdminOverviewPage() {
  const [o, orders, errors] = await Promise.all([
    authedApi<AdminOverview>("/admin/overview"),
    // Secondary widgets: show "—" rather than failing the whole page.
    serverApi<AdminOrderList>("/admin/orders?pageSize=1").catch(() => null),
    serverApi<{ open: number }>("/admin/errors?state=open").catch(() => null),
  ]);
  const pendingOrders = orders?.counts.PENDING ?? 0;
  const openOrders = orders ? OPEN_ORDER_STATUSES.reduce((a, s) => a + (orders.counts[s] ?? 0), 0) : null;
  const total = o.cards.total;
  const claimed = total - (o.cards.UNASSIGNED ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Platform overview" subtitle="Live totals across all accounts. 30-day figures are rolling." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Users" value={nf.format(o.users)} />
        <Stat label="Organizations" value={nf.format(o.organizations)} />
        <Stat label="Cards (all)" value={nf.format(total)} sub={`${nf.format(o.cards.UNASSIGNED ?? 0)} in inventory`} />
        <Stat
          label="Activation rate"
          value={`${Math.round(o.activationRate * 100)}%`}
          sub={`${nf.format(o.cards.ACTIVE ?? 0)} active of ${nf.format(claimed)} claimed`}
        />
        <Stat label="Contacts" value={nf.format(o.contacts)} />
        <Stat label="Exchanges · 30d" value={nf.format(o.exchanges30)} />
        <Stat label="Card opens · 30d" value={nf.format(o.cardOpens30)} />
        <Link href="/admin/privacy" className="block rounded-xl transition-shadow hover:shadow-sm">
          <Stat
            label="Open privacy requests"
            value={<span className={o.openPrivacyRequests > 0 ? "text-amber-700" : undefined}>{nf.format(o.openPrivacyRequests)}</span>}
            sub="Review →"
          />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link href="/admin/orders?status=PENDING" className="block rounded-xl transition-shadow hover:shadow-sm">
          <Stat
            label="Orders to confirm"
            value={<span className={pendingOrders > 0 ? "text-amber-700" : undefined}>{orders ? nf.format(pendingOrders) : "—"}</span>}
            sub="Pending →"
          />
        </Link>
        <Link href="/admin/orders" className="block rounded-xl transition-shadow hover:shadow-sm">
          <Stat label="Open orders" value={openOrders === null ? "—" : nf.format(openOrders)} sub="Not yet delivered or cancelled" />
        </Link>
        <Link href="/admin/errors" className="col-span-2 block rounded-xl transition-shadow hover:shadow-sm lg:col-span-2">
          <Stat
            label="Open errors"
            value={<span className={errors && errors.open > 0 ? "text-red-600" : undefined}>{errors ? nf.format(errors.open) : "—"}</span>}
            sub="Grouped server and browser errors →"
          />
        </Link>
      </div>

      <JobsCard />

      <section className="rounded-xl border border-border bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-semibold">Card status breakdown</h2>
          <Link href="/admin/cards" className="text-sm text-muted hover:underline">
            Open registry
          </Link>
        </div>
        <ul className="divide-y divide-border">
          {CARD_STATUSES.map((s) => {
            const n = o.cards[s] ?? 0;
            const pct = total ? (n / total) * 100 : 0;
            const color = STATUS_COLOR[s];
            return (
              <li key={s}>
                <Link href={`/admin/cards?status=${s}`} className="flex items-center gap-3 px-5 py-3 hover:bg-black/[0.02]">
                  <span className="w-36 shrink-0">
                    <Badge color={color}>{humanize(s)}</Badge>
                  </span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/[0.06]">
                    <span className={`block h-full rounded-full ${BAR[color] ?? "bg-gray-400"}`} style={{ width: `${pct}%` }} />
                  </span>
                  <span className="w-24 shrink-0 text-right text-sm tabular-nums">
                    {nf.format(n)} <span className="text-muted">· {Math.round(pct)}%</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-border px-5 py-3 text-xs text-muted">
          Activation rate = active cards ÷ claimed cards (every status except Unassigned).
        </p>
      </section>
    </div>
  );
}
