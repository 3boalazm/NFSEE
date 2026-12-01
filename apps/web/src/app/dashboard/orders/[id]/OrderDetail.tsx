"use client";

import { ArrowLeft, Check, CreditCard, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, cn, ErrorText, ORDER_STATUS_COLOR, PAYMENT_STATUS_COLOR, PageHeader, Panel } from "@/components/ui";
import { formatDate, formatMoney, formatNumber, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Order, OrderStatus } from "@/lib/types";
import { LogoField, LogoPreview, type OrderLogo } from "../LogoField";

const FLOW: OrderStatus[] = ["PENDING", "CONFIRMED", "IN_PRODUCTION", "SHIPPED", "DELIVERED"];

export function OrderDetail({ initial }: { initial: Order }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const money = (n: number) => formatMoney(n, order.currency, locale);

  async function cancel() {
    if (!window.confirm(t.orders.cancelConfirm)) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api<Order>(`/orders/${order.id}/cancel`, { method: "POST" });
      setOrder((o) => ({ ...o, ...updated }));
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const tracking = [order.carrier, order.trackingRef].some(Boolean);
  const logo: OrderLogo | null = order.logoUrl ? { url: order.logoUrl, name: order.logoName ?? "logo", type: order.logoType ?? "" } : null;
  const logoEditable = order.status === "PENDING" || order.status === "CONFIRMED";

  async function saveLogo(next: OrderLogo | null) {
    const updated = await api<Order>(`/orders/${order.id}/logo`, {
      method: "PUT",
      body: next ? { logoUrl: next.url, logoName: next.name, logoType: next.type } : { logoUrl: null },
    });
    setOrder((o) => ({ ...o, ...updated }));
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <Link href="/dashboard/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4 rtl:rotate-180" /> {t.orders.allOrders}
      </Link>
      <PageHeader
        title={`${t.orders.number} ${order.number}`}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge color={ORDER_STATUS_COLOR[order.status]}>{t.orders.statusLabels[order.status]}</Badge>
            <span>
              {t.orders.placed} {formatDate(order.createdAt, locale)}
            </span>
          </span>
        }
        actions={
          order.status === "PENDING" ? (
            <Button variant="secondary" onClick={cancel} loading={busy} className="text-red-700">
              {t.orders.cancel}
            </Button>
          ) : undefined
        }
      />
      <ErrorText>{error}</ErrorText>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {order.status === "DELIVERED" && (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
              <span>{t.orders.deliveredHint}</span>
              <Link
                href="/dashboard/cards"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-emerald-700 px-3.5 text-sm font-medium text-white hover:bg-emerald-800 sm:self-auto"
              >
                <CreditCard className="size-4" /> {t.orders.activateCards}
              </Link>
            </div>
          )}

          {order.paymentInstructions && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-950">
              <h2 className="text-sm font-semibold">{t.orders.paymentInstructions}</h2>
              <p className="mt-2 text-sm leading-relaxed" style={{ whiteSpace: "pre-line" }}>
                {order.paymentInstructions}
              </p>
            </section>
          )}

          <Panel title={t.orders.progress}>
            <Timeline order={order} />
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title={t.orders.summary}>
            <dl className="space-y-2.5 text-sm">
              <Row label={t.orders.cardType}>{order.materialName?.[locale] || t.orders.cardTypes[order.cardType]}</Row>
              <Row label={t.orders.quantity}>{formatNumber(order.quantity, locale)}</Row>
              <Row label={`${t.orders.subtotal} (${formatNumber(order.quantity, locale)} × ${money(order.unitPrice)})`}>
                {money(order.unitPrice * order.quantity)}
              </Row>
              <Row label={t.orders.shipping}>{money(order.shipping)}</Row>
              <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-base font-semibold">
                <dt>{t.orders.total}</dt>
                <dd className="tabular-nums">{money(order.total)}</dd>
              </div>
            </dl>
            <dl className="mt-4 space-y-2.5 border-t border-border pt-4 text-sm">
              <Row label={t.orders.paymentMethod}>{t.orders.paymentMethods[order.paymentMethod]}</Row>
              <Row label={t.orders.payment}>
                <Badge color={PAYMENT_STATUS_COLOR[order.paymentStatus]}>{t.orders.paymentStatusLabels[order.paymentStatus]}</Badge>
              </Row>
              {order.paidAt && <Row label={t.orders.paidOn}>{formatDate(order.paidAt, locale)}</Row>}
              {order.organization && <Row label={t.orders.orderFor}>{order.organization.name}</Row>}
              {order.organization && <Row label={t.orders.orderedBy}>{order.user.name ?? <span className="ltr">{order.user.email}</span>}</Row>}
              {order.allocatedCards > 0 && (
                <Row label={t.orders.cardsPrepared}>
                  {formatNumber(order.allocatedCards, locale)} / {formatNumber(order.quantity, locale)}
                </Row>
              )}
            </dl>
          </Panel>

          {(logo || logoEditable) && order.status !== "CANCELLED" && (
            <Panel title={t.orders.logo}>
              {logoEditable ? (
                <LogoField value={logo} onChange={saveLogo} />
              ) : (
                <div className="space-y-2">
                  {logo ? <LogoPreview logo={logo} /> : <p className="text-sm text-muted">{t.orders.logoNone}</p>}
                  <p className="text-xs text-muted">{t.orders.logoLocked}</p>
                </div>
              )}
            </Panel>
          )}

          <Panel title={t.orders.delivery}>
            <div className="space-y-1 text-sm">
              <div className="font-medium">{order.shipName}</div>
              <div className="text-muted">
                <span className="ltr">{order.shipPhone}</span>
              </div>
              <div className="text-muted">
                {order.shipAddress}
                <br />
                {order.shipCity}
              </div>
              {order.customerNote && (
                <p className="mt-3 rounded-lg bg-background px-3 py-2 text-xs text-muted" style={{ whiteSpace: "pre-line" }}>
                  {order.customerNote}
                </p>
              )}
            </div>
            {tracking && (
              <dl className="mt-4 space-y-2.5 border-t border-border pt-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t.orders.tracking}</div>
                {order.carrier && <Row label={t.orders.carrier}>{order.carrier}</Row>}
                {order.trackingRef && (
                  <Row label={t.orders.trackingRef}>
                    <span className="ltr font-mono">{order.trackingRef}</span>
                  </Row>
                )}
              </dl>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-end tabular-nums">{children}</dd>
    </div>
  );
}

function Timeline({ order }: { order: Order }) {
  const { t, locale } = useI18n();
  const dateFor: Partial<Record<OrderStatus, string | null>> = {
    PENDING: order.createdAt,
    SHIPPED: order.shippedAt,
    DELIVERED: order.deliveredAt,
    CANCELLED: order.cancelledAt,
  };

  // A cancelled order no longer says which step it reached, so show placed → cancelled.
  const steps: OrderStatus[] = order.status === "CANCELLED" ? ["PENDING", "CANCELLED"] : FLOW;
  const current = steps.indexOf(order.status);

  return (
    <ol>
      {steps.map((s, i) => {
        const reached = i <= current;
        const isCurrent = i === current;
        const cancelled = s === "CANCELLED";
        const date = dateFor[s];
        return (
          <li key={s} className="relative flex gap-3 pb-6 last:pb-0">
            {i < steps.length - 1 && (
              <span aria-hidden className={cn("absolute start-[13px] top-7 bottom-0 w-0.5", i < current ? "bg-foreground" : "bg-border")} />
            )}
            <span
              className={cn(
                "relative flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                cancelled
                  ? "border-red-600 bg-red-600 text-white"
                  : reached
                    ? "border-foreground bg-foreground text-white"
                    : "border-border bg-surface text-muted",
              )}
            >
              {cancelled ? (
                <X className="size-3.5" />
              ) : reached ? (
                <Check className="size-3.5" />
              ) : (
                <span className="text-[11px] font-semibold">{formatNumber(i + 1, locale)}</span>
              )}
            </span>
            <div className="min-w-0 pt-0.5">
              <div className={cn("text-sm", reached ? "font-semibold" : "text-muted")}>
                {t.orders.statusLabels[s]}
                {reached && date && <span className="ms-2 text-xs font-normal text-muted">{formatDate(date, locale)}</span>}
              </div>
              {isCurrent && <p className="mt-0.5 text-xs text-muted">{t.orders.statusHints[s]}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
