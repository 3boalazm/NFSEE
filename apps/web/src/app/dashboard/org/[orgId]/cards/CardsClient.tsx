"use client";

import { CreditCard, Download, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  CARD_STATUS_COLOR,
  CopyButton,
  EmptyState,
  ErrorText,
  Field,
  Input,
  Modal,
  Panel,
  Select,
} from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Card, CardStatus } from "@/lib/types";
import type { OrgProfile } from "../_lib/types";

type Dialog = { kind: "assign" | "replace"; card: Card } | null;

export function CardsClient({ orgId, initialCards, profiles }: { orgId: string; initialCards: Card[]; profiles: OrgProfile[] }) {
  const { t, locale } = useI18n();
  const [cards, setCards] = useState(initialCards);
  const [code, setCode] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [filter, setFilter] = useState<CardStatus | "">("");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c: Partial<Record<CardStatus, number>> = {};
    for (const card of cards) c[card.status] = (c[card.status] ?? 0) + 1;
    return c;
  }, [cards]);

  const visible = cards.filter((c) => {
    if (filter && c.status !== filter) return false;
    if (!q.trim()) return true;
    const s = q.trim().toLowerCase();
    return [c.serial, c.label, c.activeProfile?.displayName, c.owner?.email, c.owner?.name].some((v) => v?.toLowerCase().includes(s));
  });

  async function reload() {
    setCards(await api<Card[]>(`/organizations/${orgId}/cards`));
  }

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    setClaiming(true);
    setClaimError("");
    try {
      await api(`/organizations/${orgId}/cards/claim`, { method: "POST", body: { code: code.trim() } });
      setCode("");
      await reload();
    } catch (err) {
      setClaimError(errorMessage(err));
    } finally {
      setClaiming(false);
    }
  }

  async function action(card: Card, path: string, body?: unknown, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(card.id);
    setError("");
    try {
      await api(`/cards/${card.id}/${path}`, { method: "POST", body });
      await reload();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const statuses: CardStatus[] = ["ACTIVE", "PENDING_ACTIVATION", "SUSPENDED", "UNASSIGNED", "RETIRED"];

  return (
    <div className="space-y-6">
      <Panel title={t.org.claimCard}>
        <form onSubmit={claim} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={t.cards.code} hint={t.cards.claimHint} className="flex-1">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX"
              minLength={8}
              maxLength={32}
              required
            />
          </Field>
          <Button type="submit" loading={claiming} disabled={code.trim().length < 8} className="sm:mb-5">
            <Plus className="size-4" /> {t.cards.activate}
          </Button>
        </form>
        <ErrorText>{claimError}</ErrorText>
      </Panel>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={filter === ""} onClick={() => setFilter("")}>
            {t.common.all} · {cards.length}
          </FilterChip>
          {statuses
            .filter((s) => counts[s])
            .map((s) => (
              <FilterChip key={s} active={filter === s} onClick={() => setFilter(s)}>
                {t.cards.status[s]} · {counts[s]}
              </FilterChip>
            ))}
        </div>
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.common.search}
          aria-label={t.common.search}
          className="sm:w-64"
        />
      </div>

      <ErrorText>{error}</ErrorText>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState icon={<CreditCard className="size-8" />} title={cards.length ? t.common.noResults : t.cards.none} hint={cards.length ? undefined : t.cards.noneHint} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visible.map((card) => {
            const manageable = card.status !== "UNASSIGNED" && card.status !== "RETIRED";
            const isBusy = busy === card.id;
            return (
              <article key={card.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="ltr text-start font-semibold">{card.serial}</div>
                    {card.label && <div className="truncate text-sm text-muted">{card.label}</div>}
                  </div>
                  <Badge color={CARD_STATUS_COLOR[card.status] ?? "gray"}>{t.cards.status[card.status]}</Badge>
                </div>

                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-muted">{t.cards.assignedTo}</dt>
                  <dd className="min-w-0 truncate">{card.activeProfile?.displayName ?? <span className="text-muted">{t.org.unassigned}</span>}</dd>
                  {card.owner && (
                    <>
                      <dt className="text-muted">{t.org.member}</dt>
                      <dd className="ltr min-w-0 truncate text-start">{card.owner.email}</dd>
                    </>
                  )}
                  {card.activatedAt && (
                    <>
                      <dt className="text-muted">{t.cards.activatedAt}</dt>
                      <dd>{formatDate(card.activatedAt, locale)}</dd>
                    </>
                  )}
                </dl>

                {card.status === "UNASSIGNED" ? (
                  <p className="mt-3 rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-muted">
                    {locale === "ar"
                      ? "هذا الكارت محجوز لشركتك. أضفه بكود التفعيل الموجود في تغليفه ثم أسنده لعضو."
                      : "Reserved for your organization. Add it with the activation code from its packaging, then assign it to a member."}
                  </p>
                ) : card.status !== "RETIRED" ? (
                  <div className="mt-3 space-y-2">
                    <LinkRow label={t.cards.nfcUrl} url={card.nfcUrl} />
                    <div className="flex flex-wrap items-center gap-2">
                      <CopyButton value={card.qrUrl} label={`${t.cards.copyLink} (QR)`} copiedLabel={t.common.copied} />
                      <a
                        href={`/api/cards/${card.id}/qr?format=png`}
                        download={`nfsee-${card.serial}.png`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium hover:bg-black/[0.03]"
                      >
                        <Download className="size-3.5" /> QR PNG
                      </a>
                      <a
                        href={`/api/cards/${card.id}/qr?format=svg`}
                        download={`nfsee-${card.serial}.svg`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium hover:bg-black/[0.03]"
                      >
                        <Download className="size-3.5" /> SVG
                      </a>
                    </div>
                  </div>
                ) : null}

                {manageable && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button size="sm" disabled={isBusy} onClick={() => { setError(""); setDialog({ kind: "assign", card }); }}>
                      {t.org.assignTo}
                    </Button>
                    {card.activeProfile && (
                      <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => action(card, "unassign")}>
                        {t.cards.unassign}
                      </Button>
                    )}
                    {card.status === "SUSPENDED" ? (
                      <Button size="sm" variant="secondary" loading={isBusy} onClick={() => action(card, "reactivate")}>
                        {t.cards.reactivate}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isBusy}
                        onClick={() =>
                          action(
                            card,
                            "suspend",
                            undefined,
                            locale === "ar"
                              ? "إيقاف هذا الكارت؟ لن يفتح البروفايل حتى تعيد تفعيله."
                              : "Suspend this card? Taps will stop opening the profile until you reactivate it.",
                          )
                        }
                      >
                        {t.cards.suspend}
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => { setError(""); setDialog({ kind: "replace", card }); }}>
                      {t.cards.replace}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {dialog?.kind === "assign" && (
        <AssignDialog
          card={dialog.card}
          profiles={profiles}
          error={error}
          onClose={() => setDialog(null)}
          onSubmit={(profileId) => action(dialog.card, "assign", { profileId })}
        />
      )}
      {dialog?.kind === "replace" && (
        <ReplaceDialog card={dialog.card} error={error} onClose={() => setDialog(null)} onSubmit={(c) => action(dialog.card, "replace", { code: c })} />
      )}
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active ? "border-foreground bg-foreground text-white" : "border-border bg-surface text-foreground/80 hover:bg-black/[0.03]"
      }`}
    >
      {children}
    </button>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 text-xs text-muted">{label}</span>
      <code className="ltr min-w-0 flex-1 truncate rounded-md bg-black/[0.04] px-2 py-1 text-xs">{url}</code>
      <CopyButton value={url} label={t.common.copy} copiedLabel={t.common.copied} />
    </div>
  );
}

function AssignDialog({
  card,
  profiles,
  error,
  onClose,
  onSubmit,
}: {
  card: Card;
  profiles: OrgProfile[];
  error: string;
  onClose: () => void;
  onSubmit: (profileId: string) => Promise<boolean>;
}) {
  const { t, locale } = useI18n();
  const [profileId, setProfileId] = useState(card.activeProfile?.id ?? profiles[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  return (
    <Modal open onClose={onClose} title={`${t.org.assignTo} · ${card.serial}`}>
      {profiles.length === 0 ? (
        <p className="text-sm text-muted">
          {locale === "ar"
            ? "لا توجد بروفايلات للشركة بعد. ادعُ أعضاء من صفحة الفريق — يُنشأ بروفايل الشركة عند قبول الدعوة."
            : "No organization profiles yet. Invite members from the Team tab — an organization profile is created when they accept."}
        </p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            const ok = await onSubmit(profileId);
            setSaving(false);
            if (ok) onClose();
          }}
        >
          <Field label={t.org.member}>
            <Select value={profileId} onChange={(e) => setProfileId(e.target.value)} className="w-full">
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {`${p.displayName}${p.status !== "PUBLISHED" ? ` (${t.editor.draft})` : ""}`}
                </option>
              ))}
            </Select>
          </Field>
          <ErrorText>{error}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={saving} disabled={!profileId}>
              {t.common.save}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function ReplaceDialog({ card, error, onClose, onSubmit }: { card: Card; error: string; onClose: () => void; onSubmit: (code: string) => Promise<boolean> }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Modal open onClose={onClose} title={`${t.cards.replace} · ${card.serial}`}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          const ok = await onSubmit(code.trim());
          setSaving(false);
          if (ok) onClose();
        }}
      >
        <p className="text-sm text-muted">{t.cards.replaceHint}</p>
        <Field label={t.cards.code}>
          <Input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} minLength={8} maxLength={32} required />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="danger" loading={saving} disabled={code.trim().length < 8}>
            {t.cards.replace}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
