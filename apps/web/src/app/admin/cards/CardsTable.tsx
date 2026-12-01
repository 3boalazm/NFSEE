"use client";

import { ExternalLink, ScrollText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, CopyButton, ErrorText, Field, Modal, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { EmptyRow, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, humanize, type OrgOption, STATUS_COLOR } from "../_components/shared";

export interface AdminCard {
  id: string;
  serial: string;
  token: string;
  status: string;
  chip: string;
  type: string;
  materialId: string | null;
  createdAt: string;
  activatedAt: string | null;
  nfcUrl: string;
  qrUrl: string;
  owner: { email: string; name: string | null } | null;
  organization: { id: string; name: string } | null;
  activeProfile: { slug: string; displayName: string } | null;
  activationCode: { consumedAt: string | null; expiresAt: string } | null;
  batch: { name: string; materialName: { en: string; ar: string } | null } | null;
}

function codeState(c: AdminCard): { label: string; color: "green" | "amber" | "red" | "gray" } {
  if (!c.activationCode) return { label: "No code", color: "gray" };
  if (c.activationCode.consumedAt) return { label: "Used", color: "green" };
  if (new Date(c.activationCode.expiresAt) < new Date()) return { label: "Expired", color: "red" };
  return { label: "Unused", color: "amber" };
}

export function CardsTable({ items, orgs }: { items: AdminCard[]; orgs: OrgOption[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<{ serial: string; activationCode: string } | null>(null);
  const [allocating, setAllocating] = useState<AdminCard | null>(null);
  const [allocOrg, setAllocOrg] = useState("");

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const suspend = (c: AdminCard) =>
    confirm(`Suspend card ${c.serial}? Taps and scans will stop resolving to the profile until it is reactivated.`) &&
    run(`suspend:${c.id}`, () => api(`/admin/cards/${c.id}/suspend`, { method: "POST" }));

  const reactivate = (c: AdminCard) =>
    confirm(`Reactivate card ${c.serial}?`) && run(`reactivate:${c.id}`, () => api(`/admin/cards/${c.id}/reactivate`, { method: "POST" }));

  const regenerate = (c: AdminCard) =>
    confirm(`Generate a new activation code for ${c.serial}? The code printed on the packaging stops working immediately.`) &&
    run(`code:${c.id}`, async () => {
      const r = await api<{ serial: string; activationCode: string }>(`/admin/cards/${c.id}/activation-code`, { method: "POST" });
      setNewCode(r);
    });

  function openAllocate(c: AdminCard) {
    setAllocOrg(c.organization?.id ?? "");
    setError(null);
    setAllocating(c);
  }

  async function saveAllocation() {
    const c = allocating;
    if (!c) return;
    await run(`alloc:${c.id}`, async () => {
      await api(`/admin/cards/${c.id}/allocate`, { method: "POST", body: { organizationId: allocOrg || null } });
      setAllocating(null);
    });
  }

  return (
    <>
      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5">
          <ErrorText>{error}</ErrorText>
        </div>
      )}

      <TableShell minWidth={1080}>
        <thead>
          <tr>
            <Th>Card</Th>
            <Th>Status</Th>
            <Th>Owner / profile</Th>
            <Th>Organization</Th>
            <Th>Hardware</Th>
            <Th>Activation code</Th>
            <Th>Dates</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && <EmptyRow colSpan={8}>No cards match these filters.</EmptyRow>}
          {items.map((c) => {
            const cs = codeState(c);
            return (
              <tr key={c.id} className="hover:bg-black/[0.015]">
                <Td>
                  <div className="whitespace-nowrap font-mono text-sm font-medium">{c.serial}</div>
                  <div className="font-mono text-[11px] text-muted" title="Card token">{c.token}</div>
                  {c.batch && <div className="mt-0.5 text-xs text-muted">{c.batch.name}</div>}
                </Td>
                <Td>
                  <Badge color={STATUS_COLOR[c.status] ?? "gray"}>{humanize(c.status)}</Badge>
                </Td>
                <Td>
                  {c.owner ? (
                    <>
                      <div className="max-w-[14rem] truncate">{c.owner.name ?? "—"}</div>
                      <div className="max-w-[14rem] truncate text-xs text-muted">{c.owner.email}</div>
                    </>
                  ) : (
                    <span className="text-muted">Unclaimed</span>
                  )}
                  {c.activeProfile && (
                    <a href={`/p/${c.activeProfile.slug}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium hover:underline">
                      {c.activeProfile.displayName} <ExternalLink className="size-3" />
                    </a>
                  )}
                </Td>
                <Td>{c.organization ? <span className="max-w-[12rem] truncate">{c.organization.name}</span> : <span className="text-muted">—</span>}</Td>
                <Td className="whitespace-nowrap text-xs">
                  <div className="font-mono">{c.chip}</div>
                  <div className="text-muted">{c.batch?.materialName?.en || c.batch?.materialName?.ar || c.materialId || humanize(c.type)}</div>
                </Td>
                <Td>
                  <Badge color={cs.color}>{cs.label}</Badge>
                  {c.activationCode && !c.activationCode.consumedAt && (
                    <div className="mt-1 whitespace-nowrap text-[11px] text-muted">exp. {fmtDate(c.activationCode.expiresAt, false)}</div>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-xs text-muted">
                  <div>Created {fmtDate(c.createdAt, false)}</div>
                  {c.activatedAt && <div>Activated {fmtDate(c.activatedAt, false)}</div>}
                </Td>
                <Td>
                  <div className="flex min-w-[15rem] flex-wrap gap-1.5">
                    {(c.status === "ACTIVE" || c.status === "PENDING_ACTIVATION") && (
                      <Button size="sm" variant="secondary" loading={busy === `suspend:${c.id}`} onClick={() => suspend(c)}>
                        Suspend
                      </Button>
                    )}
                    {c.status === "SUSPENDED" && (
                      <Button size="sm" variant="secondary" loading={busy === `reactivate:${c.id}`} onClick={() => reactivate(c)}>
                        Reactivate
                      </Button>
                    )}
                    {c.status === "UNASSIGNED" && (
                      <>
                        <Button size="sm" variant="secondary" loading={busy === `code:${c.id}`} onClick={() => regenerate(c)}>
                          New code
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openAllocate(c)}>
                          Allocate
                        </Button>
                      </>
                    )}
                    <CopyButton value={c.nfcUrl} label="NFC URL" copiedLabel="Copied" />
                    <Link
                      href={`/admin/audit?entityType=card&entityId=${c.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-black/5"
                      title="Audit trail"
                    >
                      <ScrollText className="size-4" /> Audit
                    </Link>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>

      <Modal open={!!newCode} onClose={() => setNewCode(null)} title="New activation code">
        {newCode && (
          <div className="space-y-4">
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
              This code is shown <strong>only once</strong>. Give it to the customer now; it cannot be retrieved later.
            </div>
            <div className="text-center">
              <div className="text-xs text-muted">Card {newCode.serial}</div>
              <div className="mt-1 select-all font-mono text-2xl font-semibold tracking-widest">{newCode.activationCode}</div>
            </div>
            <div className="flex justify-end gap-2">
              <CopyButton value={newCode.activationCode} label="Copy code" copiedLabel="Copied" size="md" />
              <Button onClick={() => setNewCode(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!allocating} onClose={() => setAllocating(null)} title={`Allocate ${allocating?.serial ?? ""}`}>
        {allocating && (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Reserve this unclaimed card for an organization&apos;s order, or return it to retail stock.
            </p>
            <Field label="Organization">
              <Select value={allocOrg} onChange={(e) => setAllocOrg(e.target.value)} className="w-full">
                <option value="">— None (retail stock) —</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAllocating(null)}>
                Cancel
              </Button>
              <Button loading={busy === `alloc:${allocating.id}`} onClick={saveAllocation}>
                Save
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
