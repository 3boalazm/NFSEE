import Link from "next/link";
import { Badge, Input, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import { EmptyRow, FilterForm, Pager, TableShell, Td, Th } from "../_components/Table";
import {
  type AdminOrderList,
  cnTab,
  fmtDate,
  fmtMoney,
  humanize,
  nf,
  ORDER_STATUS_COLOR,
  ORDER_STATUSES,
  type OrderStatus,
  PAYMENT_STATUS_COLOR,
  pageParam,
  param,
  qs,
  materialOf,
} from "../_components/shared";

export const metadata = { title: "Orders" };

const PAGE_SIZE = 25;

export default async function AdminOrdersPage(props: PageProps<"/admin/orders">) {
  const sp = await props.searchParams;
  const q = param(sp, "q");
  const statusRaw = param(sp, "status");
  const status = ORDER_STATUSES.includes(statusRaw as OrderStatus) ? (statusRaw as OrderStatus) : undefined;
  const page = pageParam(sp);

  const data = await authedApi<AdminOrderList>(`/admin/orders${qs({ status, q, page, pageSize: PAGE_SIZE })}`);
  const all = Object.values(data.counts).reduce<number>((a, n) => a + (n ?? 0), 0);

  return (
    <div>
      <PageHeader
        title="Card orders"
        subtitle="Customer orders for physical cards: confirm, allocate stock, ship and track payment."
      />

      <div className="mb-4 flex gap-1 overflow-x-auto">
        <Link href={`/admin/orders${qs({ q })}`} className={cnTab(!status)}>
          All <span className="tabular-nums opacity-70">{nf.format(all)}</span>
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={`/admin/orders${qs({ status: s, q })}`} className={cnTab(status === s)}>
            {humanize(s)} <span className="tabular-nums opacity-70">{nf.format(data.counts[s] ?? 0)}</span>
          </Link>
        ))}
      </div>

      <FilterForm action="/admin/orders" clearHref={q ? `/admin/orders${qs({ status })}` : undefined}>
        {status && <input type="hidden" name="status" value={status} />}
        <Input name="q" defaultValue={q} placeholder="Order number, email, name, phone, organization…" className="w-full sm:w-80" />
      </FilterForm>

      <TableShell minWidth={1080}>
        <thead>
          <tr>
            <Th>Order</Th>
            <Th>Customer</Th>
            <Th>Cards</Th>
            <Th className="text-right">Total</Th>
            <Th>Payment</Th>
            <Th>Status</Th>
            <Th className="text-right">Allocated</Th>
          </tr>
        </thead>
        <tbody>
          {data.items.length === 0 && (
            <EmptyRow colSpan={7}>{q || status ? "No orders match these filters." : "No orders yet."}</EmptyRow>
          )}
          {data.items.map((o) => {
            const fullyAllocated = o.allocatedCards >= o.quantity;
            return (
              <tr key={o.id} className="hover:bg-black/[0.015]">
                <Td>
                  <Link href={`/admin/orders/${o.id}`} className="whitespace-nowrap font-mono text-sm font-medium hover:underline">
                    {o.number}
                  </Link>
                  <div className="whitespace-nowrap text-xs text-muted">{fmtDate(o.createdAt)}</div>
                </Td>
                <Td>
                  <div className="max-w-[16rem] truncate">{o.user.name ?? o.shipName}</div>
                  <div className="max-w-[16rem] truncate text-xs text-muted">{o.user.email}</div>
                  {o.organization && <div className="max-w-[16rem] truncate text-xs text-muted">{o.organization.name}</div>}
                </Td>
                <Td className="whitespace-nowrap">
                  {materialOf(o)} <span className="text-muted">× {nf.format(o.quantity)}</span>
                  {o.logoUrl && <span className="ms-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">Logo</span>}
                </Td>
                <Td className="whitespace-nowrap text-right tabular-nums">{fmtMoney(o.total, o.currency)}</Td>
                <Td>
                  <div className="whitespace-nowrap text-xs">{humanize(o.paymentMethod)}</div>
                  <div className="mt-1">
                    <Badge color={PAYMENT_STATUS_COLOR[o.paymentStatus] ?? "gray"}>{humanize(o.paymentStatus)}</Badge>
                  </div>
                </Td>
                <Td>
                  <Badge color={ORDER_STATUS_COLOR[o.status] ?? "gray"}>{humanize(o.status)}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-right tabular-nums">
                  <span className={fullyAllocated || o.status === "CANCELLED" ? "text-muted" : "font-medium text-amber-700"}>
                    {nf.format(o.allocatedCards)}
                  </span>
                  <span className="text-muted"> / {nf.format(o.quantity)}</span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>
      <Pager basePath="/admin/orders" params={{ status, q }} page={data.page} pageSize={data.pageSize} total={data.total} />
    </div>
  );
}
