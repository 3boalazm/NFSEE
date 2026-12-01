"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ErrorText, Field, Modal, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { fmtDate, nf, type PrivacyPreview, type PrivacyRequest } from "../_components/shared";

const PREVIEW_LIMIT = 200;

function plural(n: number, one: string, many = `${one}s`) {
  return `${nf.format(n)} ${n === 1 ? one : many}`;
}

export function PrivacyReview({ request }: { request: PrivacyRequest }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<PrivacyPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fulfilNote, setFulfilNote] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [mode, setMode] = useState<"fulfil" | "reject">("fulfil");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verified = !!request.verifiedAt;
  const isDelete = request.type === "DELETE";

  async function load() {
    setLoading(true);
    setLoadError(null);
    setPreview(null);
    try {
      setPreview(await api<PrivacyPreview>(`/admin/privacy-requests/${request.id}/preview`));
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  function openReview() {
    setOpen(true);
    setError(null);
    setMode(verified ? "fulfil" : "reject");
    void load();
  }

  const contacts = preview?.contacts ?? [];
  const owners = new Set(contacts.map((c) => c.owner.email)).size;
  const truncated = contacts.length >= PREVIEW_LIMIT;
  const target = [request.email, request.phone].filter(Boolean).join(" or ");

  function fulfilQuestion(): string {
    const more = truncated ? " (at least — the preview is capped)" : "";
    if (isDelete) {
      return [
        `Fulfil the deletion request for ${target}?`,
        "",
        `• Permanently delete ${plural(contacts.length, "contact record")}${more} matching this email/phone, in every account.`,
        `• Redact ${plural(preview?.exchanges ?? 0, "exchange record")} (only the fact that an exchange happened is kept).`,
        `• Strip the email/phone from ${plural(preview?.consents ?? 0, "consent record")}.`,
        `• Notify ${plural(owners, "account owner")} that a contact was removed.`,
        "• Email the requester that their data was deleted.",
        "",
        "This cannot be undone.",
      ].join("\n");
    }
    return [
      `Fulfil the correction request for ${target}?`,
      "",
      `• Send the requester's message to ${plural(owners, "account owner")} holding ${plural(contacts.length, "matching contact")}${more}.`,
      "• Mark the request resolved and email the requester.",
      "",
      "No data is changed by NFSEE; the owners make the correction.",
    ].join("\n");
  }

  async function act(kind: "fulfil" | "reject") {
    setError(null);
    if (kind === "reject" && rejectNote.trim().length < 3) return setError("Explain why the request is rejected (at least 3 characters).");
    if (kind === "fulfil" && !confirm(fulfilQuestion())) return;
    if (kind === "reject" && !confirm(`Reject this request from ${request.email}? It will be closed with your note.`)) return;
    setBusy(true);
    try {
      await api(`/admin/privacy-requests/${request.id}/${kind}`, {
        method: "POST",
        body: kind === "fulfil" ? { note: fulfilNote.trim() || undefined } : { note: rejectNote.trim() },
      });
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant={verified ? "primary" : "secondary"} onClick={openReview}>
        Review
      </Button>

      <Modal open={open} onClose={() => !busy && setOpen(false)} title={isDelete ? "Review deletion request" : "Review correction request"} wide>
        <div className="space-y-5 whitespace-normal text-left text-sm">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{request.email}</span>
              {request.phone && <span className="font-mono text-xs text-muted">{request.phone}</span>}
              {verified ? <Badge color="green">Email confirmed</Badge> : <Badge color="amber">Waiting for requester to confirm email</Badge>}
            </div>
            <div className="text-xs text-muted">
              Received {fmtDate(request.createdAt)}
              {request.verifiedAt && <> · confirmed {fmtDate(request.verifiedAt)}</>}
            </div>
            {request.message && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-black/[0.03] px-3 py-2">{request.message}</p>}
          </div>

          {loading && (
            <div className="flex items-center gap-2 py-6 text-muted">
              <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> Finding matching records…
            </div>
          )}
          {loadError && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5">
              <ErrorText>{loadError}</ErrorText>
              <Button size="sm" variant="secondary" onClick={load}>
                Retry
              </Button>
            </div>
          )}

          {preview && !loading && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Contacts", contacts.length, truncated ? "200+" : undefined],
                  ["Account owners", owners],
                  ["Exchanges", preview.exchanges],
                  ["Consents", preview.consents],
                ].map(([label, n, override]) => (
                  <div key={label as string} className="rounded-lg border border-border px-3 py-2">
                    <div className="text-[11px] font-medium text-muted">{label}</div>
                    <div className="text-lg font-semibold tabular-nums">{(override as string) ?? nf.format(n as number)}</div>
                  </div>
                ))}
              </div>

              <div className="overflow-hidden rounded-lg border border-border">
                <div className="max-h-64 overflow-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="sticky top-0 bg-surface">
                      <tr className="text-muted">
                        <th className="border-b border-border px-3 py-2 font-semibold">Contact</th>
                        <th className="border-b border-border px-3 py-2 font-semibold">Company</th>
                        <th className="border-b border-border px-3 py-2 font-semibold">Held by</th>
                        <th className="border-b border-border px-3 py-2 font-semibold">Added</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contacts.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-muted">
                            No contact records match this email or phone.
                          </td>
                        </tr>
                      )}
                      {contacts.map((c) => (
                        <tr key={c.id} className="border-b border-border last:border-0">
                          <td className="px-3 py-2 align-top">
                            <div className="font-medium">
                              {c.fullName} {c.deletedAt && <Badge color="gray">In trash</Badge>}
                            </div>
                            <div className="text-muted">{[c.email, c.phone].filter(Boolean).join(" · ") || "—"}</div>
                          </td>
                          <td className="px-3 py-2 align-top">{c.company ?? "—"}</td>
                          <td className="px-3 py-2 align-top">
                            <div className="break-all">{c.owner.email}</div>
                            {c.organization && <div className="text-muted">{c.organization.name}</div>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top text-muted">{fmtDate(c.createdAt, false)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setMode("fulfil")}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ${mode === "fulfil" ? "bg-foreground text-white" : "hover:bg-black/5"}`}
                >
                  Fulfil
                </button>
                <button
                  type="button"
                  onClick={() => setMode("reject")}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ${mode === "reject" ? "bg-foreground text-white" : "hover:bg-black/5"}`}
                >
                  Reject
                </button>
              </div>

              {mode === "fulfil" ? (
                <div className="space-y-3">
                  {!verified && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                      The requester has not confirmed their email yet, so this request cannot be fulfilled. Unconfirmed requests are
                      deleted automatically by the retention job.
                    </p>
                  )}
                  {isDelete ? (
                    <div className="flex gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <div>
                        Fulfilling <strong>permanently deletes</strong> every matching contact in every account, redacts the exchange records,
                        strips the email/phone from consent records, notifies the owners and emails the requester.{" "}
                        <strong>This cannot be undone.</strong>
                      </div>
                    </div>
                  ) : (
                    <p className="text-muted">
                      Fulfilling sends the requester&apos;s message to each owner holding a matching contact so they can correct it, then closes
                      the request and emails the requester.
                    </p>
                  )}
                  <Field label="Note (optional)" hint="Internal; stored with the resolution.">
                    <Textarea value={fulfilNote} onChange={(e) => setFulfilNote(e.target.value)} rows={2} maxLength={1000} />
                  </Field>
                  <ErrorText>{error}</ErrorText>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                      Close
                    </Button>
                    <Button variant={isDelete ? "danger" : "primary"} disabled={!verified} loading={busy} onClick={() => act("fulfil")}>
                      {isDelete ? `Delete ${contacts.length ? plural(contacts.length, "contact") : "data"}` : "Notify owners & resolve"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <Field label="Reason" hint="Required. Stored with the request (e.g. duplicate, could not identify the person).">
                    <Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} rows={2} maxLength={1000} />
                  </Field>
                  <ErrorText>{error}</ErrorText>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                      Close
                    </Button>
                    <Button variant="secondary" loading={busy} disabled={rejectNote.trim().length < 3} onClick={() => act("reject")}>
                      Reject request
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
