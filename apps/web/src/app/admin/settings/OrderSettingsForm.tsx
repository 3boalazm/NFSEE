"use client";

import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Button, ErrorText, Field, Input, Panel, Select, Textarea, cn } from "@/components/ui";
import { api, errorMessage, uploadImage } from "@/lib/api.client";
import { fmtMoney } from "../_components/shared";

type InventoryType = "PVC_STANDARD" | "METAL";
type MethodKey = "CASH_ON_DELIVERY" | "INSTAPAY" | "BANK_TRANSFER";

export interface Material {
  id: string;
  nameEn: string;
  nameAr: string;
  unitPrice: number;
  imageUrl: string | null;
  enabled: boolean;
  inventoryType: InventoryType;
}

export interface OrderSettings {
  currency: "EGP";
  materials: Material[];
  shipping: number;
  freeShippingFromQty: number | null;
  maxQuantity: number;
  paymentMethods: Record<MethodKey, { enabled: boolean; instructionsEn: string; instructionsAr: string }>;
}

/** Material row while editing: price is the raw EGP text the admin typed. */
type MaterialDraft = Omit<Material, "unitPrice"> & { price: string };

const MAX_MATERIALS = 20;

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
const toDrafts = (ms: Material[]): MaterialDraft[] => ms.map(({ unitPrice, ...m }) => ({ ...m, price: toEgp(unitPrice) }));
const materialLabel = (m: { nameEn: string; nameAr: string }, i: number) => m.nameEn.trim() || m.nameAr.trim() || `Material ${i + 1}`;

/** JSON with sorted keys, so key order never makes the form look changed. */
function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, val: unknown) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : val,
  );
}

/** Stable id for a new material: slug of the English name, made unique. */
function newMaterialId(name: string, taken: Set<string>) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "material";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors", checked ? "bg-emerald-600" : "bg-gray-300")}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

function MaterialPhoto({ url, onChange, label }: { url: string | null; onChange: (url: string | null) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await uploadImage(file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="w-28 shrink-0">
      <div className="relative h-20 w-28 overflow-hidden rounded-lg border border-dashed border-border bg-black/[0.02]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- uploads come from Blob or local disk; no fixed host for next/image
          <img src={url} alt={`${label} photo`} className="h-full w-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-muted hover:bg-black/[0.03]"
          >
            <ImagePlus className="h-5 w-5" />
            {busy ? "Uploading…" : "Add photo"}
          </button>
        )}
        {url && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`Remove ${label} photo`}
            className="absolute end-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/75"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      {url && (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="mt-1 text-xs text-muted underline-offset-2 hover:underline">
          {busy ? "Uploading…" : "Replace"}
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <p className="mt-1 text-[11px] text-muted">Optional · JPG/PNG/WebP ≤ 4 MB</p>
    </div>
  );
}

export function OrderSettingsForm({ initial }: { initial: OrderSettings }) {
  const router = useRouter();
  const [saved, setSaved] = useState<OrderSettings>(initial);
  const [materials, setMaterials] = useState<MaterialDraft[]>(() => toDrafts(initial.materials));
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
      materials: materials.map(({ price, ...m }) => ({ ...m, nameEn: m.nameEn.trim(), nameAr: m.nameAr.trim(), unitPrice: toPiastres(price) })),
      shipping: toPiastres(shipping),
      freeShippingFromQty: freeFrom.trim() === "" ? null : Number(freeFrom),
      maxQuantity: Number(maxQuantity),
      paymentMethods: methods,
    }),
    [materials, shipping, freeFrom, maxQuantity, methods],
  );
  const dirty = stableJson(draft) !== stableJson(saved);

  function localProblems(d: OrderSettings): string[] {
    const p: string[] = [];
    d.materials.forEach((m, i) => {
      const label = materialLabel(m, i);
      if (!m.nameEn && !m.nameAr) p.push(`Material ${i + 1}: add a name`);
      if (Number.isNaN(m.unitPrice) || m.unitPrice < 0) p.push(`${label}: enter a valid price`);
      else if (m.enabled && m.unitPrice === 0) p.push(`${label}: price must be more than 0`);
    });
    if (!d.materials.some((m) => m.enabled)) p.push("Enable at least one material");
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
      setMaterials(toDrafts(next.materials));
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
    setMaterials(toDrafts(saved.materials));
    setShipping(toEgp(saved.shipping));
    setFreeFrom(saved.freeShippingFromQty === null ? "" : String(saved.freeShippingFromQty));
    setMaxQuantity(String(saved.maxQuantity));
    setMethods(saved.paymentMethods);
    setErrors([]);
  }

  const setMaterial = (i: number, patch: Partial<MaterialDraft>) => setMaterials((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const move = (i: number, dir: -1 | 1) =>
    setMaterials((ms) => {
      const j = i + dir;
      if (j < 0 || j >= ms.length) return ms;
      const next = [...ms];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  function addMaterial() {
    setMaterials((ms) => [
      ...ms,
      { id: newMaterialId(`material-${ms.length + 1}`, new Set(ms.map((m) => m.id))), nameEn: "", nameAr: "", price: "", imageUrl: null, enabled: true, inventoryType: "PVC_STANDARD" },
    ]);
  }
  function removeMaterial(i: number) {
    const m = materials[i]!;
    if (!confirm(`Remove "${materialLabel(m, i)}"? Customers won't see it anymore. Existing orders keep its name and price.`)) return;
    setMaterials((ms) => ms.filter((_, j) => j !== i));
  }

  const setMethod = (key: MethodKey, patch: Partial<OrderSettings["paymentMethods"][MethodKey]>) => setMethods((m) => ({ ...m, [key]: { ...m[key], ...patch } }));

  const example = draft.materials.find((m) => m.enabled && m.unitPrice > 0);
  const exampleQty = 5;
  const exampleShip = draft.freeShippingFromQty !== null && exampleQty >= draft.freeShippingFromQty ? 0 : draft.shipping;

  return (
    <div className="space-y-6">
      <Panel
        title="Materials and prices"
        action={
          <Button size="sm" variant="secondary" onClick={addMaterial} disabled={materials.length >= MAX_MATERIALS}>
            <Plus className="h-4 w-4" /> Add material
          </Button>
        }
      >
        <p className="-mt-1 mb-4 text-sm text-muted">
          Each material shows on the order form with its name in the customer&apos;s language, its price and its photo if you add one. Turn one off to hide it without deleting it.
        </p>
        <div className="space-y-4">
          {materials.map((m, i) => {
            const label = materialLabel(m, i);
            return (
              <div key={m.id} className={cn("rounded-xl border border-border p-4", !m.enabled && "bg-black/[0.02]")}>
                <div className="flex flex-wrap gap-4">
                  <MaterialPhoto url={m.imageUrl} onChange={(imageUrl) => setMaterial(i, { imageUrl })} label={label} />
                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                    <Field label="Name (English)">
                      <Input value={m.nameEn} maxLength={60} placeholder="e.g. Bamboo card" onChange={(e) => setMaterial(i, { nameEn: e.target.value })} />
                    </Field>
                    <Field label="الاسم (عربي)">
                      <Input dir="rtl" value={m.nameAr} maxLength={60} placeholder="مثلًا: كارت بامبو" onChange={(e) => setMaterial(i, { nameAr: e.target.value })} />
                    </Field>
                    <Field label="Price per card (EGP)">
                      <Input type="number" inputMode="decimal" min={0} step="0.01" value={m.price} onChange={(e) => setMaterial(i, { price: e.target.value })} />
                    </Field>
                    <Field label="Cards come from" hint="Inventory stock used when auto-allocating cards to an order">
                      <Select value={m.inventoryType} onChange={(e) => setMaterial(i, { inventoryType: e.target.value as InventoryType })}>
                        <option value="PVC_STANDARD">PVC inventory</option>
                        <option value="METAL">Metal inventory</option>
                      </Select>
                    </Field>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Toggle checked={m.enabled} onChange={(enabled) => setMaterial(i, { enabled })} label={`Offer ${label}`} />
                    {m.enabled ? "Shown to customers" : "Hidden from customers"}
                  </label>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${label} up`}>
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === materials.length - 1} aria-label={`Move ${label} down`}>
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeMaterial(i)} aria-label={`Remove ${label}`} className="text-red-600">
                      <Trash2 className="h-4 w-4" /> Remove
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
          {materials.length === 0 && <p className="text-sm text-muted">No materials yet. Add at least one so customers can order.</p>}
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
            Example: {exampleQty} × {materialLabel(example, 0)} = {fmtMoney(example.unitPrice * exampleQty)} + shipping {exampleShip === 0 ? "free" : fmtMoney(exampleShip)} ={" "}
            <span className="font-semibold text-foreground">{fmtMoney(example.unitPrice * exampleQty + exampleShip)}</span>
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
                    <Textarea rows={3} dir="rtl" maxLength={1000} value={v.instructionsAr} placeholder={m.placeholderAr} onChange={(e) => setMethod(m.key, { instructionsAr: e.target.value })} />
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
