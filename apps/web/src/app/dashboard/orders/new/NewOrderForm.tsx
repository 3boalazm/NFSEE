"use client";

import { ArrowLeft, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, cn, ErrorText, Field, Input, PageHeader, Panel, Select, Textarea } from "@/components/ui";
import { formatMoney, formatNumber, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Order, OrderCatalog, PaymentMethod } from "@/lib/types";
import { LogoField, type OrderLogo } from "../LogoField";

const OPTION =
  "flex cursor-pointer gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:bg-black/[0.02] has-[:checked]:border-foreground has-[:checked]:ring-1 has-[:checked]:ring-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand";

export function NewOrderForm({
  catalog,
  adminOrgs,
  defaultName,
}: {
  catalog: OrderCatalog;
  adminOrgs: { id: string; name: string }[];
  defaultName: string;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const money = (n: number) => formatMoney(n, catalog.currency, locale);

  const [materialId, setMaterialId] = useState<string>(catalog.materials[0]?.id ?? "");
  const [qtyText, setQtyText] = useState("1");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(catalog.paymentMethods[0]?.method ?? "CASH_ON_DELIVERY");
  const [organizationId, setOrganizationId] = useState("");
  const [shipName, setShipName] = useState(defaultName);
  const [shipPhone, setShipPhone] = useState("");
  const [shipCity, setShipCity] = useState("");
  const [shipAddress, setShipAddress] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [logo, setLogo] = useState<OrderLogo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = Number.parseInt(qtyText, 10);
  const qtyValid = Number.isInteger(parsed) && parsed >= 1 && parsed <= catalog.maxQuantity;
  const quantity = qtyValid ? parsed : 0;
  const material = catalog.materials.find((m) => m.id === materialId);
  const unitPrice = material?.unitPrice ?? 0;
  const subtotal = unitPrice * quantity;
  const freeShip = catalog.freeShippingFromQty !== null && quantity >= catalog.freeShippingFromQty;
  const shipping = freeShip ? 0 : catalog.shipping;
  const total = quantity > 0 ? subtotal + shipping : 0;

  function step(delta: number) {
    const base = Number.isInteger(parsed) ? parsed : 0;
    setQtyText(String(Math.min(catalog.maxQuantity, Math.max(1, base + delta))));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!qtyValid) return;
    setBusy(true);
    setError(null);
    try {
      const order = await api<Order>("/orders", {
        method: "POST",
        body: {
          materialId,
          quantity,
          paymentMethod,
          ...(organizationId ? { organizationId } : {}),
          shipName: shipName.trim(),
          shipPhone: shipPhone.trim(),
          shipCity: shipCity.trim(),
          shipAddress: shipAddress.trim(),
          ...(customerNote.trim() ? { customerNote: customerNote.trim() } : {}),
          ...(logo ? { logoUrl: logo.url, logoName: logo.name, logoType: logo.type } : {}),
        },
      });
      router.push(`/dashboard/orders/${order.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/dashboard/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4 rtl:rotate-180" /> {t.orders.allOrders}
      </Link>
      <PageHeader title={t.orders.newTitle} subtitle={t.orders.newSubtitle} />

      <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Panel title={t.orders.cardType}>
            <div className="space-y-5">
              <fieldset>
                <legend className="sr-only">{t.orders.cardType}</legend>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {catalog.materials.map((c) => (
                    <label key={c.id} className={cn(OPTION, "flex-col gap-2 p-3")}>
                      <input
                        type="radio"
                        name="materialId"
                        value={c.id}
                        checked={materialId === c.id}
                        onChange={() => setMaterialId(c.id)}
                        className="sr-only"
                      />
                      <MaterialImage url={c.imageUrl} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{(locale === "ar" ? c.nameAr : c.nameEn) || c.name}</span>
                        <span className="mt-0.5 block text-sm tabular-nums text-muted">
                          {money(c.unitPrice)} <span className="text-xs">/ {t.orders.perCard}</span>
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <Field label={t.orders.quantity} hint={t.orders.maxPerOrder.replace("{n}", formatNumber(catalog.maxQuantity, locale))}>
                <div className="flex w-40 items-center gap-1.5">
                  <Button type="button" variant="secondary" className="w-10 shrink-0 px-0" onClick={() => step(-1)} disabled={quantity <= 1 && qtyValid} aria-label={t.orders.decrease}>
                    <Minus className="size-4" />
                  </Button>
                  <Input
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={1}
                    max={catalog.maxQuantity}
                    required
                    value={qtyText}
                    onChange={(e) => setQtyText(e.target.value)}
                    onBlur={() => qtyText !== "" && !qtyValid && step(0)}
                    className="text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <Button type="button" variant="secondary" className="w-10 shrink-0 px-0" onClick={() => step(1)} disabled={quantity >= catalog.maxQuantity} aria-label={t.orders.increase}>
                    <Plus className="size-4" />
                  </Button>
                </div>
              </Field>

              {adminOrgs.length > 0 && (
                <Field label={t.orders.orderFor} hint={t.orders.orderForHint}>
                  <Select className="w-full" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>
                    <option value="">{t.orders.orderForMe}</option>
                    {adminOrgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Panel>

          <Panel title={t.orders.paymentMethod}>
            <fieldset>
              <legend className="sr-only">{t.orders.paymentMethod}</legend>
              <div className="space-y-2.5">
                {catalog.paymentMethods.map((m) => (
                  <label key={m.method} className={OPTION}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={m.method}
                      checked={paymentMethod === m.method}
                      onChange={() => setPaymentMethod(m.method)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden
                      className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-border peer-checked:border-foreground peer-checked:[&>span]:block"
                    >
                      <span className="hidden size-2 rounded-full bg-foreground" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{t.orders.paymentMethods[m.method]}</span>
                      <span className="mt-0.5 block text-xs text-muted">{t.orders.paymentMethodHints[m.method]}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </Panel>

          <Panel title={t.orders.delivery}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.orders.shipName}>
                <Input value={shipName} onChange={(e) => setShipName(e.target.value)} required minLength={2} maxLength={100} autoComplete="name" />
              </Field>
              <Field label={t.orders.shipPhone}>
                <Input
                  type="tel"
                  dir="ltr"
                  value={shipPhone}
                  onChange={(e) => setShipPhone(e.target.value)}
                  required
                  minLength={6}
                  maxLength={30}
                  autoComplete="tel"
                  placeholder="01xxxxxxxxx"
                  className="text-start"
                />
              </Field>
              <Field label={t.orders.shipCity} className="sm:col-span-2">
                <Input value={shipCity} onChange={(e) => setShipCity(e.target.value)} required minLength={2} maxLength={60} autoComplete="address-level2" />
              </Field>
              <Field label={t.orders.shipAddress} className="sm:col-span-2">
                <Textarea
                  rows={2}
                  value={shipAddress}
                  onChange={(e) => setShipAddress(e.target.value)}
                  required
                  minLength={5}
                  maxLength={300}
                  autoComplete="street-address"
                  placeholder={t.orders.shipAddressPh}
                />
              </Field>
              <Field label={t.orders.logo} className="sm:col-span-2">
                <LogoField value={logo} onChange={setLogo} />
              </Field>
              <Field label={t.orders.customerNote} className="sm:col-span-2">
                <Textarea rows={2} value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} maxLength={500} placeholder={t.orders.customerNotePh} />
              </Field>
            </div>
          </Panel>
        </div>

        <aside className="lg:sticky lg:top-20">
          <Panel title={t.orders.summary}>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">
                  {t.orders.subtotal}{" "}
                  <span className="whitespace-nowrap">
                    ({formatNumber(quantity, locale)} × {money(unitPrice)})
                  </span>
                </dt>
                <dd className="shrink-0 tabular-nums">{money(subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t.orders.shipping}</dt>
                <dd className="shrink-0 tabular-nums">{freeShip ? t.orders.freeShipping : money(shipping)}</dd>
              </div>
              {catalog.freeShippingFromQty !== null && !freeShip && catalog.shipping > 0 && (
                <p className="text-xs text-muted">
                  {t.orders.freeShippingFrom.replace("{n}", formatNumber(catalog.freeShippingFromQty, locale))}
                </p>
              )}
              <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-base font-semibold">
                <dt>{t.orders.total}</dt>
                <dd className="shrink-0 tabular-nums">{money(total)}</dd>
              </div>
            </dl>
            <div className="mt-3 text-xs text-muted">
              {material && ((locale === "ar" ? material.nameAr : material.nameEn) || material.name)} · {t.orders.paymentMethods[paymentMethod]}
            </div>
            <div className="mt-5 space-y-3">
              <ErrorText>{error}</ErrorText>
              <Button type="submit" className="w-full" loading={busy} disabled={!qtyValid || !material}>
                {t.orders.place}
              </Button>
              <p className="text-center text-xs text-muted">{t.orders.placeHint}</p>
            </div>
          </Panel>
        </aside>
      </form>
    </div>
  );
}

/** Admin-uploaded material photo, or a neutral card shape when there is none. */
function MaterialImage({ url }: { url: string | null }) {
  const box = "aspect-[8/5] w-full rounded-lg ring-1 ring-inset ring-black/10";
  if (!url) return <span aria-hidden className={cn(box, "bg-gradient-to-br from-foreground to-zinc-700")} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- admin uploads from Blob or local disk; no fixed host for next/image
    <img src={url} alt="" loading="lazy" className={cn(box, "object-cover")} />
  );
}
