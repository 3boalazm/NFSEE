"use client";

import { CreditCard, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, EmptyState, ErrorText, Field, Input, Modal, PageHeader, Select } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Card } from "@/lib/types";
import { CardItem } from "./CardItem";

export interface ProfileOption {
  id: string;
  displayName: string;
  slug: string;
  organizationId: string | null;
  organizationName: string | null;
}

export function CardsClient({ initialCards, profiles }: { initialCards: Card[]; profiles: ProfileOption[] }) {
  const { t, locale } = useI18n();
  const [cards, setCards] = useState(initialCards);
  const [claimOpen, setClaimOpen] = useState(false);
  const [justClaimed, setJustClaimed] = useState<string | null>(null);

  async function reload() {
    try {
      setCards(await api<Card[]>("/cards"));
    } catch {
      /* keep the current list */
    }
  }

  function replaceCard(card: Card) {
    setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, ...card } : c)));
  }

  const active = cards.filter((c) => c.status !== "RETIRED");
  const retired = cards.filter((c) => c.status === "RETIRED");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.cards.title}
        subtitle={t.cards.testHint}
        actions={
          <Button onClick={() => setClaimOpen(true)}>
            <Plus className="size-4" /> {t.cards.claim}
          </Button>
        }
      />

      {justClaimed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>
            {locale === "ar" ? "تم تفعيل الكارت" : "Card activated"} <span className="ltr font-mono">{justClaimed}</span>. {t.cards.testHint}
          </span>
          <button className="text-xs font-medium underline" onClick={() => setJustClaimed(null)}>
            {t.common.close}
          </button>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<CreditCard className="size-8" />}
            title={t.cards.none}
            hint={t.cards.noneHint}
            action={<Button onClick={() => setClaimOpen(true)}>{t.cards.claim}</Button>}
          />
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {active.map((c) => (
            <CardItem key={c.id} card={c} profiles={profiles} onChange={replaceCard} onReload={reload} />
          ))}
        </div>
      )}

      <p className="text-sm text-muted">
        {t.orders.needMore}{" "}
        <Link href="/dashboard/orders/new" className="font-medium text-foreground underline underline-offset-2 hover:no-underline">
          {t.orders.orderCards}
        </Link>
      </p>

      {retired.length > 0 && (
        <details className="group rounded-xl border border-border bg-surface">
          <summary className="cursor-pointer select-none px-5 py-3.5 text-sm font-semibold">
            {t.cards.status.RETIRED} ({retired.length})
          </summary>
          <div className="grid gap-4 border-t border-border p-4 xl:grid-cols-2">
            {retired.map((c) => (
              <CardItem key={c.id} card={c} profiles={profiles} onChange={replaceCard} onReload={reload} />
            ))}
          </div>
        </details>
      )}

      <ClaimModal
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        profiles={profiles.filter((p) => !p.organizationId)}
        onClaimed={async (card) => {
          setClaimOpen(false);
          setJustClaimed(card.serial);
          await reload();
        }}
      />
    </div>
  );
}

function ClaimModal({
  open,
  onClose,
  profiles,
  onClaimed,
}: {
  open: boolean;
  onClose: () => void;
  profiles: ProfileOption[];
  onClaimed: (card: Card) => void;
}) {
  const { t, locale } = useI18n();
  const [code, setCode] = useState("");
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setCode("");
    setError(null);
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const card = await api<Card>("/cards/claim", {
        method: "POST",
        body: { code: code.trim(), ...(profiles.length > 1 && profileId ? { profileId } : {}) },
      });
      setCode("");
      onClaimed(card);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={close} title={t.cards.claim}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">{t.cards.claimHint}</p>
        <Field label={t.cards.code}>
          <Input
            dir="ltr"
            autoFocus
            required
            minLength={8}
            maxLength={32}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="font-mono tracking-wider"
            placeholder="XXXX-XXXX-XXXX"
          />
        </Field>
        {profiles.length > 1 && (
          <Field label={t.cards.assignedTo}>
            <Select className="w-full" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} (/{p.slug})
                </option>
              ))}
            </Select>
          </Field>
        )}
        {profiles.length === 0 && (
          <p className="text-xs text-muted">
            {locale === "ar"
              ? "سيتم ربط الكارت ببروفايل لاحقًا."
              : "The card will be linked to a profile later."}
          </p>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            {t.common.cancel}
          </Button>
          <Button type="submit" loading={busy} disabled={code.trim().length < 8}>
            {t.cards.activate}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
