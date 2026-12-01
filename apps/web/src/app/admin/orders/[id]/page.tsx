import { ArrowLeft, Download, FileText, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { ApiError, authedApi } from "@/lib/api.server";
import {
  type AdminOrderDetail,
  fmtDate,
  fmtMoney,
  humanize,
  nf,
  ORDER_STATUS_COLOR,
  PAYMENT_STATUS_COLOR,
  materialOf,
} from "../../_components/shared";
import { AdminNotePanel, Fulfilment, PaymentPanel, StatusActions } from "./OrderControls";

async function loadOrder(id: string): Promise<AdminOrderDetail> {
  try {
    return await authedApi<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
}

export async function generateMetadata(props: PageProps<"/admin/orders/[id]">) {
  const { id } = await props.params;
  try {
    const o = await authedApi<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`);
    return { title: `Order ${o.number}` };
  } catch {
    return { title: "Order" };
  }
}

export default async function AdminOrderPage(props: PageProps<"/admin/orders/[id]">) {
  const { id } = await props.params;
  const o = await loadOrder(id);
  const money = (n: number) => fmtMoney(n, o.currency);

  const timeline: [string, string | null][] = [
    ["Placed", o.createdAt],
    ["Paid", o.paidAt],
    ["Shipped", o.shippedAt],
    ["Delivered", o.deliveredAt],
    ["Cancelled", o.cancelledAt],
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:underline">
          <ArrowLeft className="size-4" /> All orders
        </Link>
        <PageHeader
          title={`Order ${o.number}`}
          subtitle={`${materialOf(o)} × ${nf.format(o.quantity)} · ${money(o.total)} · placed ${fmtDate(o.createdAt)}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge color={ORDER_STATUS_COLOR[o.status] ?? "gray"}>{humanize(o.status)}</Badge>
              <Badge color={PAYMENT_STATUS_COLOR[o.paymentStatus] ?? "gray"}>
                {humanize(o.paymentStatus)} · {humanize(o.paymentMethod)}
              </Badge>
            </div>
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <StatusActions
            key={`${o.status}:${o.carrier}:${o.trackingRef}`}
            allowed={o.allowedTransitions}
            order={{
              id: o.id,
              number: o.number,
              status: o.status,
              quantity: o.quantity,
              allocatedCards: o.cards.length,
              paymentMethod: o.paymentMethod,
              paymentStatus: o.paymentStatus,
              carrier: o.carrier,
              trackingRef: o.trackingRef,
            }}
          />

          <Fulfilment
            id={o.id}
            number={o.number}
            status={o.status}
            cardType={materialOf(o)}
            quantity={o.quantity}
            inventoryAvailable={o.inventoryAvailable}
            dedicatedCards={o.dedicatedCards ?? 0}
            cards={o.cards}
          />
        </div>

        <div className="min-w-0 space-y-6">
          <Panel
            title="Logo / design"
            action={
              o.logoUrl ? (
                <a
                  href={o.logoUrl}
                  download={o.logoName ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]"
                >
                  <Download className="size-4" /> Download
                </a>
              ) : undefined
            }
          >
            {o.logoUrl ? (
              <a href={o.logoUrl} target="_blank" rel="noreferrer" className="block space-y-2">
                {o.logoType === "application/pdf" || o.logoUrl.toLowerCase().endsWith(".pdf") ? (
                  <span className="flex h-28 items-center justify-center rounded-lg bg-red-50 text-red-700">
                    <FileText className="size-8" />
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- uploads come from Blob or local disk; no fixed host for next/image
                  <img
                    src={o.logoUrl}
                    alt="Customer logo"
                    className="h-40 w-full rounded-lg border border-border bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:16px_16px] object-contain"
                  />
                )}
                <span className="block truncate text-sm font-medium" dir="auto">
                  {o.logoName}
                </span>
              </a>
            ) : (
              <p className="text-sm text-muted">No logo attached. The customer can add one until production starts.</p>
            )}
          </Panel>

          <Panel title="Customer & shipping">
            <div className="space-y-4 text-sm">
              <div>
                <div className="font-medium">{o.user.name ?? "—"}</div>
                <a href={`mailto:${o.user.email}`} className="break-all text-muted hover:underline">
                  {o.user.email}
                </a>
                {o.organization && <div className="mt-0.5 text-muted">Organization: {o.organization.name}</div>}
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <Link href={`/admin/users?q=${encodeURIComponent(o.user.email)}`} className="text-muted hover:underline">
                    Find user →
                  </Link>
                  <span className="text-muted">Emails in {o.user.locale === "ar" ? "Arabic" : "English"}</span>
                </div>
              </div>
              <div className="border-t border-border pt-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted">Ship to</div>
                <div className="mt-1 font-medium">{o.shipName}</div>
                <a href={`tel:${o.shipPhone}`} className="inline-flex items-center gap-1.5 font-mono text-sm hover:underline">
                  <Phone className="size-3.5" /> {o.shipPhone}
                </a>
                <p className="mt-1 whitespace-pre-wrap break-words">{o.shipAddress}</p>
                <p className="text-muted">{o.shipCity}</p>
              </div>
              {o.customerNote && (
                <div className="border-t border-border pt-4">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted">Customer note</div>
                  <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-amber-50 px-3 py-2 text-amber-950">{o.customerNote}</p>
                </div>
              )}
            </div>
          </Panel>

          <PaymentPanel
            key={`${o.paymentStatus}:${o.paymentRef}`}
            total={money(o.total)}
            order={{
              id: o.id,
              number: o.number,
              paymentMethod: o.paymentMethod,
              paymentStatus: o.paymentStatus,
              paymentRef: o.paymentRef,
              paidAt: o.paidAt,
            }}
          />

          <Panel title="Summary">
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">
                {materialOf(o)} × {nf.format(o.quantity)} @ {money(o.unitPrice)}
              </dt>
              <dd className="text-right tabular-nums">{money(o.unitPrice * o.quantity)}</dd>
              <dt className="text-muted">Shipping</dt>
              <dd className="text-right tabular-nums">{money(o.shipping)}</dd>
              <dt className="border-t border-border pt-1.5 font-medium">Total</dt>
              <dd className="border-t border-border pt-1.5 text-right font-semibold tabular-nums">{money(o.total)}</dd>
            </dl>
            <ul className="mt-4 space-y-1 border-t border-border pt-4 text-xs">
              {timeline
                .filter(([, at]) => at)
                .map(([label, at]) => (
                  <li key={label} className="flex justify-between gap-3">
                    <span className="text-muted">{label}</span>
                    <span className="tabular-nums">{fmtDate(at)}</span>
                  </li>
                ))}
            </ul>
            <Link
              href={`/admin/audit?entityType=card_order&entityId=${o.id}`}
              className="mt-3 inline-block text-xs text-muted hover:underline"
            >
              Audit trail →
            </Link>
          </Panel>

          <AdminNotePanel id={o.id} note={o.adminNote} />
        </div>
      </div>
    </div>
  );
}
