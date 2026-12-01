"use client";

import { ChevronDown, Download, History, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, CARD_STATUS_COLOR, CopyButton, ErrorText, Field, Input, Modal, Select, cn } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Card } from "@/lib/types";
import type { ProfileOption } from "./CardsClient";

type AssignmentHistory = NonNullable<Card["history"]>;

export function CardItem({
  card,
  profiles,
  onChange,
  onReload,
}: {
  card: Card;
  profiles: ProfileOption[];
  onChange: (card: Card) => void;
  onReload: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "suspend" | "assign" | "replace" | "unassign">(null);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(card.label ?? "");
  const [history, setHistory] = useState<AssignmentHistory | null>(card.history ?? null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const retired = card.status === "RETIRED";
  const suspended = card.status === "SUSPENDED";
  const qrBase = `/api/cards/${card.id}/qr`;

  async function run(key: string, fn: () => Promise<Card>) {
    setBusy(key);
    setError(null);
    try {
      const updated = await fn();
      onChange(updated);
      if (updated.history) setHistory(updated.history);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function toggleHistory() {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && !history) {
      setHistoryLoading(true);
      try {
        const full = await api<Card>(`/cards/${card.id}`);
        setHistory(full.history ?? []);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setHistoryLoading(false);
      }
    }
  }

  async function saveLabel(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run("label", () =>
      api<Card>(`/cards/${card.id}`, { method: "PATCH", body: { label: label.trim() || undefined } }),
    );
    if (ok) setEditing(false);
  }

  return (
    <article className={cn("rounded-xl border border-border bg-surface", retired && "opacity-75")}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={saveLabel} className="flex flex-wrap items-center gap-2">
              <Input
                autoFocus
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t.cards.label}
                aria-label={t.cards.label}
                className="h-8 max-w-56"
              />
              <Button size="sm" type="submit" loading={busy === "label"}>
                {t.common.save}
              </Button>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setLabel(card.label ?? "");
                }}
              >
                {t.common.cancel}
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5">
              <h3 className="truncate font-semibold">{card.label || <span className="ltr font-mono">{card.serial}</span>}</h3>
              {!retired && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded-md p-1 text-muted hover:bg-black/5"
                  aria-label={`${t.common.edit} ${t.cards.label}`}
                  title={t.cards.label}
                >
                  <Pencil className="size-3.5" />
                </button>
              )}
            </div>
          )}
          {card.label && (
            <div className="mt-0.5 text-xs text-muted">
              {t.cards.serial}: <span className="ltr font-mono">{card.serial}</span>
            </div>
          )}
        </div>
        <Badge color={CARD_STATUS_COLOR[card.status]}>{t.cards.status[card.status]}</Badge>
      </div>

      <div className="flex flex-col gap-4 p-5 sm:flex-row">
        {!retired && (
          <a href={`${qrBase}?format=svg`} target="_blank" rel="noreferrer" className="shrink-0 self-start" title={t.cards.qrUrl}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${qrBase}?format=svg`}
              alt={`QR ${card.serial}`}
              width={112}
              height={112}
              loading="lazy"
              className="size-28 rounded-lg border border-border bg-white p-1.5"
            />
          </a>
        )}
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">{t.cards.assignedTo}</dt>
          <dd className="min-w-0 truncate">
            {card.activeProfile ? (
              <>
                <span className="font-medium">{card.activeProfile.displayName}</span>{" "}
                <span className="ltr text-xs text-muted">/{card.activeProfile.slug}</span>
              </>
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>
          <dt className="text-muted">{t.cards.activatedAt}</dt>
          <dd>{formatDate(card.activatedAt, locale)}</dd>
          <dt className="text-muted">{t.cards.nfcUrl}</dt>
          <dd className="min-w-0 truncate">
            <a href={card.nfcUrl} target="_blank" rel="noreferrer" className="ltr text-xs hover:underline" dir="ltr">
              {card.nfcUrl}
            </a>
          </dd>
          <dt className="text-muted">{t.cards.qrUrl}</dt>
          <dd className="min-w-0 truncate">
            <a href={card.qrUrl} target="_blank" rel="noreferrer" className="ltr text-xs hover:underline" dir="ltr">
              {card.qrUrl}
            </a>
          </dd>
          {card.owner && card.organizationId && (
            <>
              <dt className="text-muted">{t.contacts.owner}</dt>
              <dd className="ltr min-w-0 truncate text-xs">{card.owner.name ?? card.owner.email}</dd>
            </>
          )}
        </dl>
      </div>

      {!retired && (
        <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3.5">
          <CopyButton value={card.nfcUrl} label={`${t.common.copy} ${t.cards.nfcUrl}`} copiedLabel={t.common.copied} />
          <CopyButton value={card.qrUrl} label={`${t.common.copy} ${t.cards.qrUrl}`} copiedLabel={t.common.copied} />
          <a
            href={`${qrBase}?format=png`}
            download={`${card.serial}-qr.png`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]"
          >
            <Download className="size-3.5" /> {t.cards.downloadQr} <span className="ltr text-xs text-muted">PNG</span>
          </a>
          <a
            href={`${qrBase}?format=svg`}
            download={`${card.serial}-qr.svg`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]"
          >
            <Download className="size-3.5" /> <span className="ltr">SVG</span>
          </a>
        </div>
      )}

      {!retired && (
        <div className="flex flex-wrap gap-2 px-5 pb-3.5">
          {suspended ? (
            <Button
              size="sm"
              variant="secondary"
              loading={busy === "reactivate"}
              onClick={() => run("reactivate", () => api<Card>(`/cards/${card.id}/reactivate`, { method: "POST" }))}
            >
              {t.cards.reactivate}
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setModal("suspend")}>
              {t.cards.suspend}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setModal("assign")}>
            {t.cards.assign}
          </Button>
          {card.activeProfile && (
            <Button size="sm" variant="secondary" onClick={() => setModal("unassign")}>
              {t.cards.unassign}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setModal("replace")}>
            {t.cards.replace}
          </Button>
        </div>
      )}

      {error && (
        <div className="px-5 pb-3.5">
          <ErrorText>{error}</ErrorText>
        </div>
      )}

      <div className="border-t border-border">
        <button
          type="button"
          onClick={toggleHistory}
          aria-expanded={historyOpen}
          className="flex w-full items-center justify-between gap-2 px-5 py-3 text-sm font-medium hover:bg-black/[0.02]"
        >
          <span className="flex items-center gap-2">
            <History className="size-4 text-muted" /> {t.cards.history}
          </span>
          <ChevronDown className={cn("size-4 text-muted transition-transform", historyOpen && "rotate-180")} />
        </button>
        {historyOpen && (
          <div className="px-5 pb-4">
            {historyLoading ? (
              <p className="text-sm text-muted">{t.common.loading}</p>
            ) : !history || history.length === 0 ? (
              <p className="text-sm text-muted">{t.common.noResults}</p>
            ) : (
              <ol className="space-y-2.5 border-s border-border ps-4">
                {history.map((h) => (
                  <li key={h.id} className="relative text-sm">
                    <span
                      className={cn(
                        "absolute -start-[21px] top-1.5 size-2.5 rounded-full border-2 border-surface",
                        h.endedAt ? "bg-gray-300" : "bg-emerald-500",
                      )}
                    />
                    <div className="font-medium">
                      {h.profile.displayName} <span className="ltr text-xs font-normal text-muted">/{h.profile.slug}</span>
                    </div>
                    <div className="text-xs text-muted">
                      {formatDate(h.assignedAt, locale)} → {h.endedAt ? formatDate(h.endedAt, locale) : locale === "ar" ? "الآن" : "now"}
                      {h.reason && <> · {reasonLabel(h.reason, locale)}</>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      <Modal open={modal === "suspend"} onClose={() => setModal(null)} title={t.cards.suspend}>
        <p className="text-sm">{t.cards.suspendConfirm}</p>
        <ErrorText>{error}</ErrorText>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setModal(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            loading={busy === "suspend"}
            onClick={async () => {
              const ok = await run("suspend", () => api<Card>(`/cards/${card.id}/suspend`, { method: "POST" }));
              if (ok) setModal(null);
            }}
          >
            {t.cards.suspend}
          </Button>
        </div>
      </Modal>

      <Modal open={modal === "unassign"} onClose={() => setModal(null)} title={t.cards.unassign}>
        <p className="text-sm">
          {locale === "ar"
            ? "إلغاء ربط الكارت بالبروفايل؟ لن يفتح الكارت أي بروفايل حتى تربطه من جديد."
            : "Unlink this card from its profile? Taps won't open any profile until you assign one again."}
        </p>
        <ErrorText>{error}</ErrorText>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setModal(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            loading={busy === "unassign"}
            onClick={async () => {
              const ok = await run("unassign", () => api<Card>(`/cards/${card.id}/unassign`, { method: "POST" }));
              if (ok) setModal(null);
            }}
          >
            {t.cards.unassign}
          </Button>
        </div>
      </Modal>

      {modal === "assign" && (
        <AssignModal
          card={card}
          profiles={profiles}
          onClose={() => setModal(null)}
          onAssigned={(c) => {
            onChange(c);
            if (c.history) setHistory(c.history);
            setModal(null);
          }}
        />
      )}

      {modal === "replace" && (
        <ReplaceModal
          card={card}
          onClose={() => setModal(null)}
          onReplaced={async () => {
            setModal(null);
            await onReload();
          }}
        />
      )}
    </article>
  );
}

function reasonLabel(reason: string, locale: string) {
  const ar: Record<string, string> = { claim: "تفعيل", assign: "تغيير البروفايل", replace: "استبدال" };
  const en: Record<string, string> = { claim: "Activation", assign: "Profile change", replace: "Replacement" };
  return (locale === "ar" ? ar : en)[reason] ?? reason;
}

function AssignModal({
  card,
  profiles,
  onClose,
  onAssigned,
}: {
  card: Card;
  profiles: ProfileOption[];
  onClose: () => void;
  onAssigned: (card: Card) => void;
}) {
  const { t, locale } = useI18n();
  // Personal cards can open any of the owner's personal profiles. Org cards can open the org's profiles
  // (the full list is only visible to org admins; members fall back to their own org profile).
  const [options, setOptions] = useState<{ id: string; displayName: string; slug: string }[]>(() =>
    profiles.filter((p) => (p.organizationId ?? null) === (card.organizationId ?? null)),
  );
  const [profileId, setProfileId] = useState(card.activeProfile?.id ?? options[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!card.organizationId) return;
    let cancelled = false;
    api<{ id: string; displayName: string; slug: string }[]>(`/organizations/${card.organizationId}/profiles`)
      .then((list) => {
        if (cancelled || !list.length) return;
        setOptions(list);
        setProfileId((cur) => cur || list[0].id);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [card.organizationId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onAssigned(await api<Card>(`/cards/${card.id}/assign`, { method: "POST", body: { profileId } }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={t.cards.assign}>
      <form onSubmit={submit} className="space-y-4">
        {options.length === 0 ? (
          <p className="text-sm text-muted">{locale === "ar" ? "لا توجد بروفايلات متاحة لهذا الكارت." : "No profiles available for this card."}</p>
        ) : (
          <Field label={t.cards.assignedTo}>
            <Select className="w-full" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} (/{p.slug})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" loading={busy} disabled={!profileId || profileId === card.activeProfile?.id}>
            {t.common.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReplaceModal({ card, onClose, onReplaced }: { card: Card; onClose: () => void; onReplaced: (card: Card) => void }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onReplaced(await api<Card>(`/cards/${card.id}/replace`, { method: "POST", body: { code: code.trim() } }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={t.cards.replace}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">{t.cards.replaceHint}</p>
        <div className="rounded-lg bg-background px-3 py-2 text-sm">
          {t.cards.serial}: <span className="ltr font-mono">{card.serial}</span>
          {card.activeProfile && <> · {card.activeProfile.displayName}</>}
        </div>
        <Field label={t.cards.code}>
          <Input
            dir="ltr"
            autoFocus
            required
            minLength={8}
            maxLength={32}
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="font-mono tracking-wider"
            placeholder="XXXX-XXXX-XXXX"
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={code.trim().length < 8}>
            {t.cards.replace}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
