"use client";

import { ArrowLeft, Download, Mail, MessageCircle, Phone, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Badge, Button, CONTACT_STATUS_COLOR, ErrorText, Field, Input, Modal, Panel, Select } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { ContactDetail, ContactStatus } from "@/lib/types";
import { FollowUpText } from "../ContactsClient";
import { STATUSES } from "../filters";
import { ActivityTimeline } from "./ActivityTimeline";
import { ExchangeRecords } from "./ExchangeRecords";

type Detail = ContactDetail & { phoneNormalized?: string | null };
const FIELDS = ["fullName", "company", "position", "email", "phone", "website"] as const;
type FieldKey = (typeof FIELDS)[number];

function toDateInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const actionLink =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]";

export function ContactDetailClient({ initial }: { initial: ContactDetail }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [c, setC] = useState<Detail>(initial);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function patch(key: string, body: Record<string, unknown>) {
    setSaving(key);
    setError(null);
    try {
      setC(await api<Detail>(`/contacts/${c.id}`, { method: "PATCH", body }));
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setSaving(null);
    }
  }

  async function reload() {
    setC(await api<Detail>(`/contacts/${c.id}`));
  }

  const waNumber = (c.phoneNormalized ?? c.phone ?? "").replace(/\D/g, "");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/contacts" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4 rtl:rotate-180" /> {t.contacts.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-2xl font-semibold tracking-tight">{c.fullName}</h1>
              <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted">
              {[c.position, c.company].filter(Boolean).join(" · ") || "—"} · {t.contacts.sourceLabels[c.source]} ·{" "}
              {formatDate(c.createdAt, locale)}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {c.email && (
            <a href={`mailto:${c.email}`} className={actionLink}>
              <Mail className="size-4" /> {t.contacts.email}
            </a>
          )}
          {c.phone && (
            <a href={`tel:${c.phone.replace(/\s/g, "")}`} className={actionLink}>
              <Phone className="size-4" /> {locale === "ar" ? "اتصال" : "Call"}
            </a>
          )}
          {waNumber && (
            <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer" className={actionLink}>
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
          <a href={`/api/contacts/${c.id}/vcf`} download className={actionLink}>
            <Download className="size-4" /> vCard
          </a>
          <Button variant="ghost" size="sm" className="h-9 text-red-600 hover:bg-red-50" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="size-4" /> {t.common.delete}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5">
          <ErrorText>{error}</ErrorText>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <DetailsPanel contact={c} saving={saving === "fields"} onSave={(body) => patch("fields", body)} />
          <ActivityTimeline contact={c} onNoteAdded={reload} />
        </div>

        <div className="min-w-0 space-y-6">
          <Panel title={locale === "ar" ? "المتابعة" : "Pipeline"}>
            <div className="space-y-4">
              <Field label={t.contacts.status}>
                <Select
                  className="w-full"
                  value={c.status}
                  disabled={saving === "status"}
                  onChange={(e) => patch("status", { status: e.target.value as ContactStatus })}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t.contacts.statusLabels[s]}
                    </option>
                  ))}
                </Select>
              </Field>

              <TagsEditor tags={c.tags} busy={saving === "tags"} onChange={(tags) => patch("tags", { tags })} />

              <FollowUpEditor
                key={c.followUpAt ?? "none"}
                value={c.followUpAt}
                busy={saving === "followUp"}
                onChange={(followUpAt) => patch("followUp", { followUpAt })}
              />
            </div>
          </Panel>

          <ExchangeRecords exchanges={c.exchanges} />

          <Panel>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t.contacts.source}</dt>
              <dd>{t.contacts.sourceLabels[c.source]}</dd>
              <dt className="text-muted">{t.contacts.date}</dt>
              <dd>{formatDate(c.createdAt, locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</dd>
              {c.profile && (
                <>
                  <dt className="text-muted">{locale === "ar" ? "عبر بروفايل" : "Via profile"}</dt>
                  <dd className="truncate">{c.profile.displayName}</dd>
                </>
              )}
              {c.owner && (
                <>
                  <dt className="text-muted">{t.contacts.owner}</dt>
                  <dd className="truncate">{c.owner.name ?? <span className="ltr">{c.owner.email}</span>}</dd>
                </>
              )}
            </dl>
          </Panel>
        </div>
      </div>

      <DeleteModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          await api(`/contacts/${c.id}`, { method: "DELETE" });
          router.push("/dashboard/contacts");
          router.refresh();
        }}
      />
    </div>
  );
}

function DetailsPanel({
  contact,
  saving,
  onSave,
}: {
  contact: Detail;
  saving: boolean;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<FieldKey, string>>(() => fieldValues(contact));

  const labels: Record<FieldKey, string> = {
    fullName: t.contacts.name,
    company: t.contacts.company,
    position: t.contacts.position,
    email: t.contacts.email,
    phone: t.contacts.phone,
    website: t.contacts.website,
  };
  const ltrFields: FieldKey[] = ["email", "phone", "website"];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // only send what changed, so the activity log records real edits
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) {
      const next = form[k].trim();
      if (next !== (contact[k] ?? "")) body[k] = k === "fullName" ? next : next || null;
    }
    if (Object.keys(body).length === 0 || (await onSave(body))) setEditing(false);
  }

  return (
    <Panel
      title={t.contacts.details}
      action={
        !editing && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setForm(fieldValues(contact));
              setEditing(true);
            }}
          >
            {t.common.edit}
          </Button>
        )
      }
    >
      {editing ? (
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map((k) => (
              <Field key={k} label={labels[k]} className={k === "fullName" ? "sm:col-span-2" : undefined}>
                <Input
                  value={form[k]}
                  required={k === "fullName"}
                  type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
                  dir={ltrFields.includes(k) ? "ltr" : undefined}
                  maxLength={k === "phone" ? 30 : k === "website" ? 300 : 120}
                  onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={saving} disabled={!form.fullName.trim()}>
              {t.common.save}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {FIELDS.map((k) => {
            const v = contact[k];
            return (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-muted">{labels[k]}</dt>
                <dd className="mt-0.5 break-words">
                  {!v ? (
                    <span className="text-muted">—</span>
                  ) : k === "email" ? (
                    <a href={`mailto:${v}`} className="ltr hover:underline">{v}</a>
                  ) : k === "phone" ? (
                    <a href={`tel:${v.replace(/\s/g, "")}`} className="ltr hover:underline">{v}</a>
                  ) : k === "website" ? (
                    <a href={/^https?:\/\//i.test(v) ? v : `https://${v}`} target="_blank" rel="noreferrer" className="ltr break-all hover:underline">
                      {v}
                    </a>
                  ) : (
                    v
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </Panel>
  );
}

function fieldValues(c: Detail): Record<FieldKey, string> {
  return {
    fullName: c.fullName,
    company: c.company ?? "",
    position: c.position ?? "",
    email: c.email ?? "",
    phone: c.phone ?? "",
    website: c.website ?? "",
  };
}

function TagsEditor({ tags, busy, onChange }: { tags: string[]; busy: boolean; onChange: (tags: string[]) => Promise<boolean> }) {
  const { t, locale } = useI18n();
  const [value, setValue] = useState("");

  async function add() {
    const tag = value.trim().replace(/^#/, "").toLowerCase().slice(0, 30);
    if (!tag) return;
    if (tags.includes(tag)) {
      setValue("");
      return;
    }
    if (await onChange([...tags, tag])) setValue("");
  }

  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{t.contacts.tags}</span>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li key={tag} className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-border">
              <bdi>#{tag}</bdi>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChange(tags.filter((x) => x !== tag))}
                className="rounded p-0.5 text-muted hover:bg-black/5 hover:text-foreground disabled:opacity-50"
                aria-label={`${t.common.remove} ${tag}`}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        value={value}
        disabled={busy || tags.length >= 20}
        maxLength={30}
        placeholder={tags.length >= 20 ? (locale === "ar" ? "الحد الأقصى 20 وسمًا" : "Max 20 tags") : t.contacts.tagsPh}
        aria-label={t.contacts.tagsPh}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          }
        }}
      />
    </div>
  );
}

function FollowUpEditor({
  value,
  busy,
  onChange,
}: {
  value: string | null;
  busy: boolean;
  onChange: (iso: string | null) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [local, setLocal] = useState(toDateInput(value));
  const lastSent = useRef(toDateInput(value));

  function commit(v: string) {
    if (v === lastSent.current) return;
    if (v) {
      const year = Number(v.slice(0, 4));
      // ignore half-typed years (the date input reports 0002, 0020… while typing)
      if (year < 2000 || year > 2100) return;
    }
    lastSent.current = v;
    onChange(v ? new Date(`${v}T09:00:00`).toISOString() : null).then((ok) => {
      if (!ok) {
        lastSent.current = toDateInput(value);
        setLocal(toDateInput(value));
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{t.contacts.followUpDate}</span>
        <FollowUpText value={value} />
      </div>
      <div className="flex gap-2">
        <Input
          type="date"
          aria-label={t.contacts.followUpDate}
          value={local}
          disabled={busy}
          className="min-w-0"
          onChange={(e) => {
            setLocal(e.target.value);
            commit(e.target.value);
          }}
          onBlur={(e) => commit(e.target.value)}
        />
        {value && (
          <Button variant="secondary" type="button" className="shrink-0" loading={busy} onClick={() => onChange(null)}>
            {t.common.remove}
          </Button>
        )}
      </div>
    </div>
  );
}

function DeleteModal({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: () => Promise<void> }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open={open} onClose={onClose} title={t.common.delete}>
      <p className="text-sm">{t.contacts.deleteConfirm}</p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          }}
        >
          {t.common.delete}
        </Button>
      </div>
    </Modal>
  );
}
