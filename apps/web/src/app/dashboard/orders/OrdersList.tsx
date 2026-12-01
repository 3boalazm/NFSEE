"use client";

import { ChevronRight, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { Badge, ORDER_STATUS_COLOR, PAYMENT_STATUS_COLOR, PageHeader } from "@/components/ui";
import { formatDate, formatMoney, formatNumber, useI18n } from "@/i18n/client";
import type { Order } from "@/lib/types";

export function OrdersList({ orders }: { orders: Order[] }) {
  const { t } = useI18n();
  const newButton = (
    <Link
      href="/dashboard/orders/new"
      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-white hover:bg-foreground/90"
    >
      <Plus className="size-4" /> {t.orders.newOrder}
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t.orders.title} subtitle={t.orders.subtitle} actions={newButton} />
      {orders.length === 0 ? <EmptyOrders action={newButton} /> : <OrderRows orders={orders} />}
    </div>
  );
}

function OrderRows({ orders }: { orders: Order[] }) {
  const { t, locale } = useI18n();
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`/dashboard/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-black/[0.02] sm:px-5">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="ltr font-mono text-sm font-semibold">{o.number}</span>
                <Badge color={ORDER_STATUS_COLOR[o.status]}>{t.orders.statusLabels[o.status]}</Badge>
                {o.status !== "CANCELLED" && (
                  <Badge color={PAYMENT_STATUS_COLOR[o.paymentStatus]}>{t.orders.paymentStatusLabels[o.paymentStatus]}</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
                <span>
                  {formatNumber(o.quantity, locale)} × {o.materialName?.[locale] || t.orders.cardTypes[o.cardType]}
                </span>
                <span>{formatDate(o.createdAt, locale)}</span>
                {o.organization && <span className="truncate">{o.organization.name}</span>}
              </div>
            </div>
            <div className="shrink-0 text-end">
              <div className="text-sm font-semibold tabular-nums">{formatMoney(o.total, o.currency, locale)}</div>
              <div className="text-xs text-muted">{t.orders.paymentMethods[o.paymentMethod]}</div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted rtl:rotate-180" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyOrders({ action }: { action: React.ReactNode }) {
  const { t, locale } = useI18n();
  const steps = [
    [t.orders.step1, t.orders.step1d],
    [t.orders.step2, t.orders.step2d],
    [t.orders.step3, t.orders.step3d],
    [t.orders.step4, t.orders.step4d],
  ] as const;
  return (
    <div className="rounded-xl border border-border bg-surface px-5 py-10 sm:px-8">
      <div className="flex flex-col items-center text-center">
        <ShoppingBag className="mb-3 size-8 text-muted" />
        <div className="font-medium">{t.orders.emptyTitle}</div>
        <p className="mt-1 text-sm text-muted">{t.orders.emptyHint}</p>
      </div>
      <ol className="mx-auto mt-6 grid max-w-3xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([title, desc], i) => (
          <li key={title} className="rounded-xl border border-border bg-background p-4">
            <span className="flex size-7 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-white">
              {formatNumber(i + 1, locale)}
            </span>
            <div className="mt-3 text-sm font-semibold">{title}</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">{desc}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex justify-center">{action}</div>
    </div>
  );
}
