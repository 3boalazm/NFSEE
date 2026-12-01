"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ErrorText, Field, Input, Panel, Textarea, cn } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { fmtMoney } from "../_components/shared";

type CardTypeKey = "PVC_STANDARD" | "METAL";
type MethodKey = "CASH_ON_DELIVERY" | "INSTAPAY" | "BANK_TRANSFER";

export interface OrderSettings {
  currency: "EGP";
  cardTypes: Record<CardTypeKey, { enabled: boolean; unitPrice: number }>;
  shipping: number;
  freeShippingFromQty: number | null;
  maxQuantity: number;
  paymentMethods: Record<MethodKey, { enabled: boolean; instructionsEn: string; instructionsAr: string }>;
}

const CARD_TYPES: { key: CardTypeKey; label: string; hint: string }[] = [
  { key: "PVC_STANDARD", label: "PVC card", hint: "Standard printed NFC card" },
  { key: "METAL", label: "Metal card", hint: "Premium metal NFC card" },
];

const METHODS: { key: MethodKey; label: string; hint: string; placeholderEn: string; placeholderAr: string }[] = [
  {
    key: "CASH_ON_DELIVERY",
    label: "Cash on delivery",
    hint: "The courier collects the payment. Delivered orders are marked paid automatically. Instructions are optional.",
    placeholderEn: "Optional, e.g. Please have the exact amount ready.",
    placeholderAr: "اختياري، مثلًا: جهّز المبلغ بالظبط من فضلك.",
  },
  {
    key: "INSTAPAY",
    label: "InstaPay",
    hint: "Shown to the customer after ordering, with the order number to put in the transfer note.",
    placeholderEn: "Send to: yourname@instapay\nName: Your Company",
    placeholderAr: "حوّل على: yourname@instapay\nالاسم: اسم الشركة",
  },
  {
    key: "BANK_TRANSFER",
    label: "Bank transfer",
    hint: "Shown to the customer after ordering, with the order number to put in the transfer note.",
    placeholderEn: "Bank: ...\nAccount name: ...\nAccount number / IBAN: ...",
    placeholderAr: "البنك: ...\nاسم الحساب: ...\nرقم الحساب / IBAN: ...",
  },
];

/** EGP text field <-> piastres. Empty or invalid input becomes NaN so the form can flag it. */
const toPiastres = (egp: string) => (egp.trim() === "" ? NaN : Math.round(Number(egp) * 100));
const toEgp = (piastres: number) => String(piastres / 100);

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-emerald-600" : "bg-gray-300",
      )}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

export function OrderSettingsForm({ initial }: { initial: OrderSettings }) {
  const router = useRouter();
  const [saved, setSaved] = useState<OrderSettings>(initial);
  const [cardTypes, setCardTypes] = useState(() =>
    Object.fromEntries(CARD_TYPES.map(({ key }) => [key, { enabled: initial.cardTypes[key].enabled, price: toEgp(initial.cardTypes[key].unitPrice) }])) as Record<
      CardTypeKey,
      { enabled: boolean; price: string }
    >,
  );
  const [shipping, setShipping] = useState(toEgp(initial.shipping));
  const [freeFrom, setFreeFrom] = useState(initial.freeShippingFromQty === null ? "" : String(initial.freeShippingFromQty));
  const [maxQuantity, setMaxQuantity] = useState(String(initial.maxQuantity));
  const [methods, setMethods] = useState(initial.paymentMethods);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [justSaved, setJustSaved] = useState(false);

  const draft: OrderSettings = useMemo(
    () => ({
      currency: "EGP",
      cardTypes: Object.fromEntries(
        CARD_TYPES.map(({ key }) => [key, { enabled: cardTypes[key].enabled, unitPrice: toPiastres(cardTypes[key].price) }]),
      ) as OrderSettings["cardTypes"],
      shipping: toPiastres(shipping),
      freeShippingFromQty: freeFrom.trim() === "" ? null : Number(freeFrom),
      maxQuantity: Number(maxQuantity),
      paymentMethods: methods,
    }),
    [cardTypes, shipping, freeFrom, maxQuantity, methods],
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  function localProblems(d: OrderSettings): string[] {
    const p: string[] = [];
    for (const { key, label } of CARD_TYPES) {
      const v = d.cardTypes[key];
      if (Number.isNaN(v.unitPrice) || v.unitPrice < 0) p.push(`${label}: enter a valid price`);
      else if (v.enabled && v.unitPrice === 0) p.push(`${label}: price must be more than 0`);
    }
    if (!CARD_TYPES.some(({ key }) => d.cardTypes[key].enabled)) p.push("Enable at least one card type");
    if (Number.isNaN(d.shipping) || d.shipping < 0) p.push("Shipping: enter a valid amount (0 for free)");
    if (d.freeShippingFromQty !== null && (!Number.isInteger(d.freeShippingFromQty) || d.freeShippingFromQty < 1)) p.push("Free shipping: enter a whole number of cards, or leave it empty");
    if (!Number.isInteger(d.maxQuantity) || d.maxQuantity < 1 || d.maxQuantity > 1000) p.push("Max cards per order must be between 1 and 1000");
    for (const m of METHODS) {
      const v = d.paymentMethods[m.key];
      if (v.enabled && m.key !== "CASH_ON_DELIVERY" && !v.instructionsEn.trim() && !v.instructionsAr.trim()) p.push(`${m.label}: add payment details before enabling it`);
    }
    if (!METHODS.some((m) => d.paymentMethods[m.key].enabled)) p.push("Enable at least one payment method");
    return p;
  }

  async function save() {
    const problems = localProblems(draft);
    setErrors(problems);
    setJustSaved(false);
    if (problems.length) return;
    setBusy(true);
    try {
      const next = await api<OrderSettings>("/admin/settings/orders", { method: "PUT", body: draft });
      setSaved(next);
      setMethods(next.paymentMethods);
      setJustSaved(true);
      router.refresh();
    } catch (e) {
      setErrors([errorMessage(e)]);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setCardTypes(
      Object.fromEntries(CARD_TYPES.map(({ key }) => [key, { enabled: saved.cardTypes[key].enabled, price: toEgp(saved.cardTypes[key].unitPrice) }])) as Record<
        CardTypeKey,
        { enabled: boolean; price: string }
      >,
    );
    setShipping(toEgp(saved.shipping));
    setFreeFrom(saved.freeShippingFromQty === null ? "" : String(saved.freeShippingFromQty));
    setMaxQuantity(String(saved.maxQuantity));
    setMethods(saved.paymentMethods);
    setErrors([]);
  }

  const setMethod = (key: MethodKey, patch: Partial<OrderSettings["paymentMethods"][MethodKey]>) =>
    setMethods((m) => ({ ...m, [key]: { ...m[key], ...patch } }));

  const example = CARD_TYPES.find(({ key }) => draft.cardTypes[key].enabled && draft.cardTypes[key].unitPrice > 0);
  const exampleQty = 5;
  const exampleShip = draft.freeShippingFromQty !== null && exampleQty >= draft.freeShippingFromQty ? 0 : draft.shipping;

  return (
    <div className="space-y-6">
      <Panel title="Card prices">
        <div className="space-y-4">
          {CARD_TYPES.map(({ key, label, hint }) => (
            <div key={key} className="flex flex-wrap items-end gap-4 border-b border-border pb-4 last:border-0 last:pb-0">
              <div className="flex min-w-48 flex-1 items-center gap-3">
                <Toggle checked={cardTypes[key].enabled} onChange={(v) => setCardTypes((c) => ({ ...c, [key]: { ...c[key], enabled: v } }))} label={`Offer ${label}`} />
                <div>
                  <div className="font-medium">{label}</div>
                  <div className="text-xs text-muted">{cardTypes[key].enabled ? hint : "Hidden from the order form"}</div>
                </div>
              </div>
              <Field label="Price per card (EGP)" className="w-48">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={cardTypes[key].price}
                  onChange={(e) => setCardTypes((c) => ({ ...c, [key]: { ...c[key], price: e.target.value } }))}
                />
              </Field>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Shipping and limits">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Shipping per order (EGP)" hint="0 = always free">
            <Input type="number" inputMode="decimal" min={0} step="0.01" value={shipping} onChange={(e) => setShipping(e.target.value)} />
          </Field>
          <Field label="Free shipping from (cards)" hint="Leave empty to always charge shipping">
            <Input type="number" inputMode="numeric" min={1} step={1} value={freeFrom} placeholder="e.g. 10" onChange={(e) => setFreeFrom(e.target.value)} />
          </Field>
          <Field label="Max cards per order" hint="1 to 1000">
            <Input type="number" inputMode="numeric" min={1} max={1000} step={1} value={maxQuantity} onChange={(e) => setMaxQuantity(e.target.value)} />
          </Field>
        </div>
        {example && !Number.isNaN(exampleShip) && (
          <p className="mt-4 text-sm text-muted">
            Example: {exampleQty} × {example.label} = {fmtMoney(draft.cardTypes[example.key].unitPrice * exampleQty)} + shipping{" "}
            {exampleShip === 0 ? "free" : fmtMoney(exampleShip)} ={" "}
            <span className="font-semibold text-foreground">{fmtMoney(draft.cardTypes[example.key].unitPrice * exampleQty + exampleShip)}</span>
          </p>
        )}
      </Panel>

      <Panel title="Payment methods">
        <div className="space-y-5">
          {METHODS.map((m) => {
            const v = methods[m.key];
            return (
              <div key={m.key} className="border-b border-border pb-5 last:border-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <Toggle checked={v.enabled} onChange={(enabled) => setMethod(m.key, { enabled })} label={`Offer ${m.label}`} />
                  <div>
                    <div className="font-medium">{m.label}</div>
                    <div className="text-xs text-muted">{m.hint}</div>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Field label="Instructions (English)">
                    <Textarea rows={3} maxLength={1000} value={v.instructionsEn} placeholder={m.placeholderEn} onChange={(e) => setMethod(m.key, { instructionsEn: e.target.value })} />
                  </Field>
                  <Field label="التعليمات (عربي)">
                    <Textarea
                      rows={3}
                      dir="rtl"
                      maxLength={1000}
                      value={v.instructionsAr}
                      placeholder={m.placeholderAr}
                      onChange={(e) => setMethod(m.key, { instructionsAr: e.target.value })}
                    />
                  </Field>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-muted">Customers see the instructions in their language; if one is empty, the other is shown.</p>
      </Panel>

      {errors.length > 0 && (
        <div className="space-y-1" role="alert">
          {errors.map((e) => (
            <ErrorText key={e}>{e}</ErrorText>
          ))}
        </div>
      )}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button onClick={save} disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
        <Button variant="secondary" onClick={reset} disabled={busy || !dirty}>
          Discard changes
        </Button>
        {justSaved && !dirty && (
          <span className="inline-flex items-center gap-1 text-sm text-emerald-700">
            <Check className="h-4 w-4" /> Saved. New orders use these settings.
          </span>
        )}
        {dirty && !busy && <span className="text-sm text-muted">Unsaved changes</span>}
      </div>
    </div>
  );
}
