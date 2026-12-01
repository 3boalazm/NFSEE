"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Modal, Select } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Contact, ContactStatus } from "@/lib/types";
import { STATUSES } from "./filters";

const EMPTY = { fullName: "", email: "", phone: "", company: "", position: "", website: "", tags: "", status: "NEW" as ContactStatus, followUpAt: "" };

export function AddContactModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { t, locale } = useI18n();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; fullName: string; duplicateId: string | null } | null>(null);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function close() {
    setForm(EMPTY);
    setError(null);
    setCreated(null);
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const tags = form.tags
        .split(/[,،]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const body: Record<string, unknown> = { fullName: form.fullName.trim(), status: form.status };
      for (const k of ["email", "phone", "company", "position", "website"] as const) {
        if (form[k].trim()) body[k] = form[k].trim();
      }
      if (tags.length) body.tags = [...new Set(tags)];
      if (form.followUpAt) body.followUpAt = new Date(`${form.followUpAt}T09:00:00`).toISOString();
      const res = await api<Contact & { possibleDuplicateId: string | null }>("/contacts", { method: "POST", body });
      onCreated();
      if (res.possibleDuplicateId) {
        setCreated({ id: res.id, fullName: res.fullName, duplicateId: res.possibleDuplicateId });
      } else {
        close();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={close} title={t.contacts.add} wide>
      {created?.duplicateId ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium">{t.contacts.duplicateWarn}</p>
              <p>
                {locale === "ar"
                  ? `تمت إضافة "${created.fullName}". راجع جهة الاتصال الموجودة وقرر إن كنت تريد الاحتفاظ بالاثنين.`
                  : `"${created.fullName}" was added. Review the existing contact and decide whether to keep both.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Link
              href={`/dashboard/contacts/${created.duplicateId}`}
              className="inline-flex h-10 items-center rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-black/[0.03]"
            >
              {locale === "ar" ? "عرض جهة الاتصال الموجودة" : "View existing contact"}
            </Link>
            <Link
              href={`/dashboard/contacts/${created.id}`}
              className="inline-flex h-10 items-center rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-black/[0.03]"
            >
              {locale === "ar" ? "فتح الجديدة" : "Open new contact"}
            </Link>
            <Button onClick={close}>{t.common.close}</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label={t.contacts.name}>
            <Input required maxLength={120} autoFocus value={form.fullName} onChange={set("fullName")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.contacts.email}>
              <Input type="email" dir="ltr" maxLength={200} value={form.email} onChange={set("email")} />
            </Field>
            <Field label={t.contacts.phone}>
              <Input type="tel" dir="ltr" maxLength={30} value={form.phone} onChange={set("phone")} />
            </Field>
            <Field label={t.contacts.company}>
              <Input maxLength={120} value={form.company} onChange={set("company")} />
            </Field>
            <Field label={t.contacts.position}>
              <Input maxLength={120} value={form.position} onChange={set("position")} />
            </Field>
            <Field label={t.contacts.website}>
              <Input dir="ltr" maxLength={300} value={form.website} onChange={set("website")} placeholder="https://" />
            </Field>
            <Field label={t.contacts.tags} hint={locale === "ar" ? "افصل بينها بفاصلة" : "Separate with commas"}>
              <Input maxLength={300} value={form.tags} onChange={set("tags")} placeholder="lead, event" />
            </Field>
            <Field label={t.contacts.status}>
              <Select className="w-full" value={form.status} onChange={set("status")}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t.contacts.statusLabels[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t.contacts.followUpDate}>
              <Input type="date" value={form.followUpAt} onChange={set("followUpAt")} />
            </Field>
          </div>
          <ErrorText>{error}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={busy} disabled={!form.fullName.trim()}>
              {t.common.add}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
