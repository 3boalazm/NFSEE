"use client";

import { AlertTriangle, Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, CopyButton, ErrorText, Field, Input, Panel, Select, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { TableShell, Td, Th } from "../_components/Table";
import Link from "next/link";
import { CHIP_TYPES, type MaterialOption, type OrgOption } from "../_components/shared";

interface CreatedCard {
  serial: string;
  activationCode: string;
  nfcUrl: string;
  qrUrl: string;
}
interface CreateResult {
  batch: { id: string; name: string; quantity: number; chipType: string; cardType: string; createdAt: string };
  cards: CreatedCard[];
}

function csvCell(v: string) {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function downloadCsv(result: CreateResult) {
  const lines = [
    ["serial", "activation_code", "nfc_url", "qr_url"].join(","),
    ...result.cards.map((c) => [c.serial, c.activationCode, c.nfcUrl, c.qrUrl].map(csvCell).join(",")),
  ];
  const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeName = result.batch.name.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "batch";
  a.href = url;
  a.download = `nfsee-encoding-${safeName}-${result.cards[0]?.serial ?? result.batch.id}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CreateBatch({ orgs, materials }: { orgs: OrgOption[]; materials: MaterialOption[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("50");
  const [chip, setChip] = useState<string>("NTAG215");
  const [materialId, setMaterialId] = useState<string>(materials.find((m) => m.enabled)?.id ?? materials[0]?.id ?? "");
  const [orgId, setOrgId] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  // Codes exist only in this tab's memory: warn before the user navigates away without saving them.
  useEffect(() => {
    if (!result || downloaded) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [result, downloaded]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const qty = Number(quantity);
    if (name.trim().length < 2) return setError("Batch name must be at least 2 characters.");
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return setError("Quantity must be a whole number between 1 and 1000.");
    if (result && !downloaded && !confirm("The activation codes of the previous batch have not been downloaded and will be lost. Continue?")) return;
    setLoading(true);
    try {
      const r = await api<CreateResult>("/admin/card-batches", {
        method: "POST",
        body: {
          name: name.trim(),
          quantity: qty,
          chip,
          materialId,
          notes: notes.trim() || undefined,
          organizationId: orgId || undefined,
        },
      });
      setResult(r);
      setDownloaded(false);
      setName("");
      setNotes("");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function dismiss() {
    if (!downloaded && !confirm("You have not downloaded the encoding sheet. These activation codes can never be shown again. Dismiss anyway?")) return;
    setResult(null);
  }

  const allCodes = result?.cards.map((c) => `${c.serial}\t${c.activationCode}`).join("\n") ?? "";

  return (
    <div className="space-y-6">
      <Panel title="Create batch">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Batch name" className="sm:col-span-2 lg:col-span-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 2026-12 PVC run A" maxLength={80} required />
          </Field>
          <Field label="Quantity" hint="1 – 1000 cards">
            <Input type="number" min={1} max={1000} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
          </Field>
          <Field label="Allocate to organization" hint="Optional: pre-assign the batch to a company order">
            <Select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="w-full">
              <option value="">— None (retail stock) —</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Chip">
            <Select value={chip} onChange={(e) => setChip(e.target.value)} className="w-full">
              {CHIP_TYPES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Material" hint="Orders for this material are filled from this stock">
            <Select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="w-full" required>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nameEn || m.nameAr}
                  {m.enabled ? "" : " (hidden from customers)"}
                </option>
              ))}
            </Select>
            <Link href="/admin/settings" className="mt-1 inline-block text-xs text-muted underline-offset-2 hover:underline">
              Manage materials
            </Link>
          </Field>
          <Field label="Notes" className="sm:col-span-2 lg:col-span-3">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} placeholder="Supplier, print spec, order reference…" />
          </Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
            <Button type="submit" loading={loading}>
              Create batch
            </Button>
            <ErrorText>{error}</ErrorText>
          </div>
        </form>
      </Panel>

      {result && (
        <div ref={resultRef} className="scroll-mt-20">
        <Panel
          title={`Batch created: ${result.batch.name} (${result.cards.length} cards)`}
          action={
            <Button variant="ghost" size="sm" onClick={dismiss}>
              Dismiss
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="flex gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="font-semibold">Activation codes are shown only once.</p>
                <p className="mt-1">
                  Only hashes are stored, so these codes cannot be recovered after you leave this page. Download the encoding sheet now and
                  store it securely. (A lost code can be replaced per card from the Cards page, which invalidates the old one.)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => {
                  downloadCsv(result);
                  setDownloaded(true);
                }}
              >
                <Download className="size-4" /> Download encoding sheet (CSV)
              </Button>
              <CopyButton value={allCodes} label="Copy serials + codes" copiedLabel="Copied" size="md" />
              {downloaded && <span className="text-sm text-emerald-700">Sheet downloaded.</span>}
            </div>

            <div className="rounded-lg border border-border bg-black/[0.02] p-4 text-sm">
              <p className="font-medium">How to use the sheet</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
                <li>
                  Write <code className="rounded bg-black/5 px-1 font-mono text-xs text-foreground">nfc_url</code> to each chip as a single{" "}
                  <strong className="text-foreground">NDEF URI record</strong> (lock the tag after writing if your process allows).
                </li>
                <li>
                  Print <code className="rounded bg-black/5 px-1 font-mono text-xs text-foreground">qr_url</code> as a QR code on the card or
                  packaging. It differs from the NFC URL only by <code className="font-mono text-xs">?s=qr</code> so scans are attributed correctly.
                </li>
                <li>
                  Print the <code className="rounded bg-black/5 px-1 font-mono text-xs text-foreground">activation_code</code> and serial on the
                  packaging insert. The customer enters the code to claim the card.
                </li>
              </ul>
            </div>

            <TableShell minWidth={820}>
              <thead>
                <tr>
                  <Th>Serial</Th>
                  <Th>Activation code</Th>
                  <Th>NFC URL (NDEF)</Th>
                  <Th>QR URL</Th>
                </tr>
              </thead>
              <tbody>
                {result.cards.map((c) => (
                  <tr key={c.serial}>
                    <Td className="whitespace-nowrap font-mono text-xs">{c.serial}</Td>
                    <Td className="whitespace-nowrap font-mono text-sm font-semibold tracking-wider">{c.activationCode}</Td>
                    <Td className="break-all font-mono text-xs text-muted">{c.nfcUrl}</Td>
                    <Td className="break-all font-mono text-xs text-muted">{c.qrUrl}</Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          </div>
        </Panel>
        </div>
      )}
    </div>
  );
}
