"use client";

import { AlertTriangle, Download, Factory } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, Panel, Select, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { EmptyRow, TableShell, Td, Th } from "../../_components/Table";
import {
  type AdminOrderCard,
  CHIP_TYPES,
  fmtDate,
  humanize,
  nf,
  type OrderStatus,
  PAYMENT_STATUS_COLOR,
  type PaymentMethod,
  type PaymentStatus,
  STATUS_COLOR,
} from "../../_components/shared";

/** Runs one mutation at a time, refreshes server data on success and keeps the API's error message. */
function useRunner() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(key);
    setError(null);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, setError, run };
}

function patchOrder(id: string, body: Record<string, unknown>) {
  return api(`/admin/orders/${id}`, { method: "PATCH", body });
}

function ErrorBox({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5">
      <ErrorText>{children}</ErrorText>
    </div>
  );
}

// ── Status ────────────────────────────────────────────────

const TRANSITION_LABEL: Record<OrderStatus, string> = {
  PENDING: "Back to pending",
  CONFIRMED: "Confirm order",
  IN_PRODUCTION: "Start production",
  SHIPPED: "Mark shipped…",
  DELIVERED: "Mark delivered",
  CANCELLED: "Cancel order",
};

const STATUS_HINT: Record<OrderStatus, string> = {
  PENDING: "New order. Check the details (and payment, for prepaid methods), then confirm it or cancel it.",
  CONFIRMED: "Confirmed. Allocate cards from inventory, then move it into production.",
  IN_PRODUCTION: "Encoding and packing. Once every card is allocated and packed, mark it shipped with the courier details.",
  SHIPPED: "On its way. Mark it delivered when the courier confirms.",
  DELIVERED: "Delivered. Nothing left to do.",
  CANCELLED: "Cancelled. Allocated cards were returned to inventory.",
};

interface StatusOrder {
  id: string;
  number: string;
  status: OrderStatus;
  quantity: number;
  allocatedCards: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  carrier: string | null;
  trackingRef: string | null;
}

export function StatusActions({ order, allowed }: { order: StatusOrder; allowed: OrderStatus[] }) {
  const { busy, error, setError, run } = useRunner();
  const [shipMode, setShipMode] = useState<"ship" | "edit" | null>(null);
  const [carrier, setCarrier] = useState(order.carrier ?? "");
  const [tracking, setTracking] = useState(order.trackingRef ?? "");

  function openShip(mode: "ship" | "edit") {
    setCarrier(order.carrier ?? "");
    setTracking(order.trackingRef ?? "");
    setError(null);
    setShipMode(mode);
  }

  async function move(to: OrderStatus) {
    if (to === "SHIPPED") return openShip("ship");
    if (to === "CANCELLED") {
      const cards =
        order.allocatedCards > 0
          ? ` The ${order.allocatedCards} allocated card(s) will be released back to inventory.`
          : "";
      if (!confirm(`Cancel order ${order.number}?${cards} The customer will be emailed. This cannot be undone.`)) return;
    }
    if (to === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY" && order.paymentStatus === "UNPAID") {
      if (!confirm(`Mark ${order.number} delivered? It is cash on delivery, so it will also be marked as paid.`)) return;
    }
    await run(`status:${to}`, () => patchOrder(order.id, { status: to }));
  }

  async function saveShipment(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { carrier: carrier.trim(), trackingRef: tracking.trim() };
    if (shipMode === "ship") body.status = "SHIPPED";
    const ok = await run("ship", () => patchOrder(order.id, body));
    if (ok) setShipMode(null);
  }

  const missing = Math.max(0, order.quantity - order.allocatedCards);
  const showShipment = order.status === "SHIPPED" || order.status === "DELIVERED" || order.carrier || order.trackingRef;

  return (
    <Panel title="Status">
      <div className="space-y-4">
        <p className="text-sm text-muted">{STATUS_HINT[order.status]}</p>

        {allowed.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {allowed.map((to) => (
              <Button
                key={to}
                variant={to === "CANCELLED" ? "danger" : allowed[0] === to ? "primary" : "secondary"}
                loading={busy === `status:${to}`}
                disabled={!!busy && busy !== `status:${to}`}
                onClick={() => move(to)}
              >
                {TRANSITION_LABEL[to]}
              </Button>
            ))}
          </div>
        )}
        {allowed.includes("SHIPPED") && missing > 0 && (
          <p className="text-xs text-amber-700">
            {nf.format(missing)} of {nf.format(order.quantity)} card(s) still need to be allocated before this order can ship.
          </p>
        )}

        {!shipMode && <ErrorBox>{error}</ErrorBox>}

        {showShipment && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-black/[0.02] px-4 py-3 text-sm">
            <div>
              <span className="text-muted">Carrier:</span> {order.carrier ?? "—"}
              <span className="mx-2 text-muted">·</span>
              <span className="text-muted">Tracking:</span> <span className="font-mono text-xs">{order.trackingRef ?? "—"}</span>
            </div>
            <Button size="sm" variant="ghost" onClick={() => openShip("edit")}>
              Edit
            </Button>
          </div>
        )}

        <p className="text-xs text-muted">Every status change emails the customer and shows up in their dashboard notifications.</p>
      </div>

      <Modal
        open={!!shipMode}
        onClose={() => setShipMode(null)}
        title={shipMode === "ship" ? `Ship ${order.number}` : "Shipment details"}
      >
        <form onSubmit={saveShipment} className="space-y-4">
          {shipMode === "ship" && missing > 0 && (
            <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              Only {nf.format(order.allocatedCards)} of {nf.format(order.quantity)} cards are allocated. Allocate the rest first.
            </div>
          )}
          <Field label="Carrier" hint="e.g. Bosta, Aramex, own courier">
            <Input value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={60} autoFocus />
          </Field>
          <Field label="Tracking reference">
            <Input value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={120} />
          </Field>
          {shipMode === "ship" && (
            <p className="text-xs text-muted">The customer gets an email with these details.</p>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setShipMode(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "ship"}>
              {shipMode === "ship" ? "Mark shipped" : "Save"}
            </Button>
          </div>
        </form>
      </Modal>
    </Panel>
  );
}

// ── Payment ───────────────────────────────────────────────

interface PaymentOrder {
  id: string;
  number: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string | null;
  paidAt: string | null;
}

export function PaymentPanel({ order, total }: { order: PaymentOrder; total: string }) {
  const { busy, error, run } = useRunner();
  const [ref, setRef] = useState(order.paymentRef ?? "");
  const dirty = ref.trim() !== (order.paymentRef ?? "");

  async function setStatus(paymentStatus: PaymentStatus) {
    if (paymentStatus === "REFUNDED" && !confirm(`Mark ${order.number} as refunded? Only do this after the money was sent back.`)) return;
    await run(`pay:${paymentStatus}`, () =>
      patchOrder(order.id, { paymentStatus, ...(dirty ? { paymentRef: ref.trim() } : {}) }),
    );
  }

  return (
    <Panel title="Payment">
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-muted">Method</dt>
          <dd>{humanize(order.paymentMethod)}</dd>
          <dt className="text-muted">Total</dt>
          <dd className="tabular-nums">{total}</dd>
          <dt className="text-muted">Status</dt>
          <dd>
            <Badge color={PAYMENT_STATUS_COLOR[order.paymentStatus] ?? "gray"}>{humanize(order.paymentStatus)}</Badge>
            {order.paidAt && order.paymentStatus === "PAID" && <span className="ml-2 text-xs text-muted">{fmtDate(order.paidAt)}</span>}
          </dd>
        </dl>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty) run("ref", () => patchOrder(order.id, { paymentRef: ref.trim() }));
          }}
          className="flex items-end gap-2"
        >
          <Field label="Payment reference" className="min-w-0 flex-1">
            <Input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} placeholder="Transfer ID, receipt no…" />
          </Field>
          <Button type="submit" variant="secondary" disabled={!dirty} loading={busy === "ref"}>
            Save
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {order.paymentStatus !== "PAID" && (
            <Button size="sm" loading={busy === "pay:PAID"} onClick={() => setStatus("PAID")}>
              Mark paid
            </Button>
          )}
          {order.paymentStatus === "PAID" && (
            <Button size="sm" variant="secondary" loading={busy === "pay:REFUNDED"} onClick={() => setStatus("REFUNDED")}>
              Mark refunded
            </Button>
          )}
        </div>
        {order.paymentMethod === "CASH_ON_DELIVERY" && order.paymentStatus === "UNPAID" && (
          <p className="text-xs text-muted">Cash on delivery: marked paid automatically when the order is delivered.</p>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Panel>
  );
}

// ── Admin note ────────────────────────────────────────────

export function AdminNotePanel({ id, note }: { id: string; note: string | null }) {
  const { busy, error, run } = useRunner();
  const [value, setValue] = useState(note ?? "");
  const [saved, setSaved] = useState(false);
  const dirty = value.trim() !== (note ?? "");

  return (
    <Panel title="Admin note">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run("note", () => patchOrder(id, { adminNote: value.trim() }));
          setSaved(ok);
        }}
        className="space-y-3"
      >
        <Textarea
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
          rows={3}
          maxLength={1000}
          placeholder="Internal only. Never shown to the customer."
        />
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" variant="secondary" disabled={!dirty} loading={busy === "note"}>
            Save note
          </Button>
          {saved && !dirty && <span className="text-xs text-emerald-700">Saved.</span>}
          <ErrorText>{error}</ErrorText>
        </div>
      </form>
    </Panel>
  );
}

// ── Fulfilment ────────────────────────────────────────────

const SERIAL_RE = /^NF-\d{6}$/;

interface FulfilmentProps {
  id: string;
  number: string;
  status: OrderStatus;
  cardType: string;
  quantity: number;
  inventoryAvailable: number;
  dedicatedCards: number;
  cards: AdminOrderCard[];
}

interface OrderBatchResult {
  batch: { id: string; name: string; quantity: number };
  cards: { serial: string; activationCode: string; nfcUrl: string; qrUrl: string }[];
}

function csvCell(v: string) {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function downloadBatchCsv(number: string, r: OrderBatchResult) {
  const lines = [
    ["serial", "activation_code", "nfc_url", "qr_url"].join(","),
    ...r.cards.map((c) => [c.serial, c.activationCode, c.nfcUrl, c.qrUrl].map(csvCell).join(",")),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `nfsee-${number.toLowerCase()}-batch.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Production run made only for this order (custom print); its cards are reserved to the order. */
function OrderBatch({ id, number, remaining, material, canCreate }: { id: string; number: string; remaining: number; material: string; canCreate: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chip, setChip] = useState<string>("NTAG215");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderBatchResult | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  // the activation codes exist only in this tab until downloaded
  useEffect(() => {
    if (!result || downloaded) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [result, downloaded]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<OrderBatchResult>(`/admin/orders/${id}/batch`, { method: "POST", body: { chip, notes: notes.trim() || undefined } });
      setResult(r);
      setDownloaded(false);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (result && !downloaded && !confirm("The activation codes have not been downloaded and will be lost. Close anyway?")) return;
    setOpen(false);
    setResult(null);
    setNotes("");
  }

  // Stays mounted after the batch fills the order, so the codes dialog isn't lost on refresh.
  if (!canCreate && !open) return null;

  return (
    <>
      <div className={canCreate ? "space-y-1.5" : "hidden"}>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          <Factory className="size-4" /> Make a batch for this order ({nf.format(remaining)})
        </Button>
        <p className="max-w-md text-xs text-muted">For custom print (logo, names): new cards made only for this order and reserved to it right away.</p>
      </div>
      <Modal open={open} onClose={close} title={result ? "Batch created" : `Make a batch for ${number}`} wide={!!result}>
        {!result ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Creates {nf.format(remaining)} new {material} card(s) with serials, NFC links and one-time activation codes, reserved to {number}. They never go to general stock; if the
              order is cancelled they are retired.
            </p>
            <Field label="Chip">
              <Select value={chip} onChange={(e) => setChip(e.target.value)} className="w-full">
                {CHIP_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Notes" hint="Optional: print spec, logo file, supplier…">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} />
            </Field>
            <ErrorBox>{error}</ErrorBox>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={create} loading={busy}>
                Create {nf.format(remaining)} card(s)
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle className="size-4 shrink-0" />
              Download the sheet now: the activation codes are shown only once. Print each code on its card&apos;s packaging.
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">Serial</th>
                    <th className="px-3 py-2">Activation code</th>
                    <th className="px-3 py-2">NFC URL</th>
                  </tr>
                </thead>
                <tbody>
                  {result.cards.map((c) => (
                    <tr key={c.serial} className="border-t border-border">
                      <td className="px-3 py-1.5 font-mono text-xs">{c.serial}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{c.activationCode}</td>
                      <td className="max-w-[16rem] truncate px-3 py-1.5 font-mono text-xs text-muted">{c.nfcUrl}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                onClick={() => {
                  downloadBatchCsv(number, result);
                  setDownloaded(true);
                }}
              >
                <Download className="size-4" /> Download sheet with codes
              </Button>
              <Button variant="secondary" onClick={close}>
                {downloaded ? "Done" : "Close"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

export function Fulfilment({ id, number, status, cardType, quantity, inventoryAvailable, dedicatedCards, cards }: FulfilmentProps) {
  const { busy, error, setError, run } = useRunner();
  const [serials, setSerials] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const allocated = cards.length;
  const remaining = Math.max(0, quantity - allocated);
  const canAllocate = (status === "CONFIRMED" || status === "IN_PRODUCTION") && remaining > 0;
  const canRelease = status === "CONFIRMED" || status === "IN_PRODUCTION" || status === "CANCELLED";
  const lowStock = remaining > 0 && inventoryAvailable < remaining && status !== "CANCELLED" && status !== "DELIVERED" && status !== "SHIPPED";

  async function allocate(list?: string[]) {
    setNotice(null);
    await run(list ? "alloc:serials" : "alloc:auto", async () => {
      const r = await api<{ allocated: string[]; remaining: number }>(`/admin/orders/${id}/allocate`, {
        method: "POST",
        body: list ? { serials: list } : {},
      });
      setNotice(
        `Allocated ${r.allocated.length} card(s)${r.allocated.length ? `: ${r.allocated.join(", ")}` : ""}. ${
          r.remaining > 0 ? `${r.remaining} still needed.` : "All cards allocated."
        }`,
      );
      if (list) setSerials("");
    });
  }

  function allocatePasted(e: React.FormEvent) {
    e.preventDefault();
    const list = [...new Set(serials.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    if (!list.length) return setError("Paste at least one serial.");
    const bad = list.filter((s) => !SERIAL_RE.test(s));
    if (bad.length) return setError(`Not a valid serial (expected NF-000123): ${bad.join(", ")}`);
    if (list.length > remaining) return setError(`Only ${remaining} more card(s) needed, you pasted ${list.length}.`);
    void allocate(list);
  }

  async function release(c: AdminOrderCard) {
    if (!confirm(`Release ${c.serial} from ${number}? It goes back to inventory.`)) return;
    setNotice(null);
    await run(`release:${c.id}`, () => api(`/admin/orders/${id}/cards/${c.id}/release`, { method: "POST" }));
  }

  return (
    <Panel
      title="Fulfilment"
      action={
        allocated > 0 ? (
          <a
            href={`/api/admin/orders/${id}/encoding.csv`}
            download
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]"
          >
            <Download className="size-4" /> Encoding CSV
          </a>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border px-4 py-3">
            <div className="text-xs font-medium text-muted">Allocated</div>
            <div className={`mt-0.5 text-xl font-semibold tabular-nums ${remaining > 0 && status !== "CANCELLED" ? "text-amber-700" : ""}`}>
              {nf.format(allocated)} <span className="text-base font-normal text-muted">/ {nf.format(quantity)}</span>
            </div>
          </div>
          <div className="rounded-lg border border-border px-4 py-3">
            <div className="text-xs font-medium text-muted">Inventory available</div>
            <div className={`mt-0.5 text-xl font-semibold tabular-nums ${lowStock ? "text-red-600" : ""}`}>{nf.format(inventoryAvailable)}</div>
            <div className="text-[11px] text-muted">Unclaimed {cardType} stock</div>
          </div>
        </div>

        {lowStock && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle className="size-4 shrink-0" />
            Not enough {cardType} stock: {nf.format(remaining)} needed, {nf.format(inventoryAvailable)} available. Make a batch for this order below, or
            <Link href="/admin/inventory" className="font-medium underline">
              add general stock →
            </Link>
          </div>
        )}

        {status === "PENDING" && remaining > 0 && (
          <p className="text-sm text-muted">Confirm the order to start allocating cards.</p>
        )}

        <OrderBatch id={id} number={number} remaining={remaining} material={cardType} canCreate={canAllocate} />

        {dedicatedCards > 0 && (
          <p className="text-sm text-muted">
            {nf.format(dedicatedCards)} of the allocated cards were made for this order. They can&apos;t be released to general stock and are retired if the order is cancelled.
          </p>
        )}

        {canAllocate && (
          <div className="grid gap-4 lg:grid-cols-[auto_1fr] lg:items-start">
            <div className="space-y-1.5">
              <Button
                loading={busy === "alloc:auto"}
                disabled={!!busy || inventoryAvailable === 0}
                onClick={() => allocate()}
              >
                Auto-allocate {nf.format(Math.min(remaining, inventoryAvailable))}
              </Button>
              <p className="text-xs text-muted">Picks the lowest serials from stock.</p>
            </div>
            <form onSubmit={allocatePasted} className="space-y-2">
              <Field label="Or allocate specific serials" hint="Scan or paste serials, separated by spaces, commas or new lines.">
                <Textarea
                  value={serials}
                  onChange={(e) => setSerials(e.target.value)}
                  rows={3}
                  placeholder={"NF-000123\nNF-000124"}
                  className="font-mono"
                />
              </Field>
              <Button type="submit" variant="secondary" size="sm" loading={busy === "alloc:serials"} disabled={!!busy || !serials.trim()}>
                Allocate pasted serials
              </Button>
            </form>
          </div>
        )}

        {notice && <p className="text-sm text-emerald-700">{notice}</p>}
        <ErrorBox>{error}</ErrorBox>

        <TableShell minWidth={720}>
          <thead>
            <tr>
              <Th>Serial</Th>
              <Th>Status</Th>
              <Th>Hardware</Th>
              <Th>NFC URL (NDEF)</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {cards.length === 0 && <EmptyRow colSpan={5}>No cards allocated yet.</EmptyRow>}
            {cards.map((c) => (
              <tr key={c.id} className="hover:bg-black/[0.015]">
                <Td className="whitespace-nowrap font-mono text-sm font-medium">{c.serial}</Td>
                <Td>
                  <Badge color={STATUS_COLOR[c.status] ?? "gray"}>{humanize(c.status)}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-xs">
                  <div className="font-mono">{c.chip}</div>
                  <div className="text-muted">{humanize(c.type)}</div>
                </Td>
                <Td className="break-all font-mono text-xs text-muted">{c.nfcUrl}</Td>
                <Td className="text-right">
                  {canRelease && c.status === "UNASSIGNED" && (
                    <Button size="sm" variant="ghost" loading={busy === `release:${c.id}`} disabled={!!busy} onClick={() => release(c)}>
                      Release
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>

        <p className="rounded-lg border border-border bg-black/[0.02] p-4 text-sm text-muted">
          Write <code className="rounded bg-black/5 px-1 font-mono text-xs text-foreground">nfc_url</code> to each chip (NDEF URI), print{" "}
          <code className="rounded bg-black/5 px-1 font-mono text-xs text-foreground">qr_url</code> as the QR, and pack each card with the
          activation code printed when its batch was created.
        </p>
      </div>
    </Panel>
  );
}
