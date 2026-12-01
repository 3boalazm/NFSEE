"use client";

import { Bell, Building2, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, cn, ErrorText, Field, Input, PageHeader, Panel, Select } from "@/components/ui";
import { setLocaleCookie, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Locale, OrgRole } from "@/lib/types";

export interface OrgMembership {
  id: string;
  role: OrgRole;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; brandColor: string | null };
}

export interface EmailPrefs {
  emailNewContacts: boolean;
  emailFollowUps: boolean;
}

export function SettingsClient({
  me,
  emailPrefs,
  memberships,
}: {
  me: { name: string | null; email: string; locale: Locale };
  emailPrefs: EmailPrefs;
  memberships: OrgMembership[];
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <PageHeader title={t.settings.title} />
      <AccountPanel me={me} />
      <EmailPrefsPanel initial={emailPrefs} />
      <OrgsPanel memberships={memberships} />
    </div>
  );
}

function AccountPanel({ me }: { me: { name: string | null; email: string; locale: Locale } }) {
  const { t, locale: uiLocale } = useI18n();
  const router = useRouter();
  const [name, setName] = useState(me.name ?? "");
  // Start from the language the dashboard is actually showing (cookie), which can differ from the stored preference.
  const [locale, setLocale] = useState<Locale>(uiLocale);
  const [saved, setSaved] = useState({ name: me.name ?? "", locale: uiLocale });
  const [storedLocale, setStoredLocale] = useState<Locale>(me.locale);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = name.trim() !== saved.name || locale !== saved.locale;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const body: { name?: string; locale?: Locale } = {};
      if (name.trim() !== saved.name) body.name = name.trim();
      if (locale !== storedLocale) body.locale = locale;
      await api("/me", { method: "PATCH", body });
      setSaved({ name: name.trim(), locale });
      setStoredLocale(locale);
      setDone(true);
      if (locale !== saved.locale) setLocaleCookie(locale);
      // refresh so the shell (name, language, direction) picks up the change
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t.settings.account}>
      <form onSubmit={submit} className="max-w-lg space-y-4">
        <Field label={t.settings.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} autoComplete="name" />
        </Field>
        <Field label={t.settings.email}>
          <Input value={me.email} readOnly disabled dir="ltr" className="bg-background" />
        </Field>
        <Field label={t.settings.language}>
          <Select className="w-full" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            <option value="en">{t.common.english}</option>
            <option value="ar">{t.common.arabic}</option>
          </Select>
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex items-center gap-3">
          <Button type="submit" loading={busy} disabled={!dirty || (name.trim() !== saved.name && name.trim().length < 2)}>
            {busy ? t.common.saving : t.common.save}
          </Button>
          {done && !dirty && <span className="text-sm text-emerald-700">{t.common.saved}</span>}
        </div>
      </form>
    </Panel>
  );
}

function EmailPrefsPanel({ initial }: { initial: EmailPrefs }) {
  const { t } = useI18n();
  const [prefs, setPrefs] = useState(initial);
  const [pending, setPending] = useState<keyof EmailPrefs | null>(null);
  const [saved, setSaved] = useState<keyof EmailPrefs | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: keyof EmailPrefs) {
    const value = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: value }));
    setPending(key);
    setSaved(null);
    setError(null);
    try {
      const r = await api<Partial<EmailPrefs>>("/me", { method: "PATCH", body: { [key]: value } });
      setPrefs((p) => ({ ...p, [key]: r?.[key] ?? value }));
      setSaved(key);
    } catch (err) {
      setPrefs((p) => ({ ...p, [key]: !value }));
      setError(errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  const rows: { key: keyof EmailPrefs; label: string; hint: string }[] = [
    { key: "emailNewContacts", label: t.settings.emailNewContacts, hint: t.settings.emailNewContactsHint },
    { key: "emailFollowUps", label: t.settings.emailFollowUps, hint: t.settings.emailFollowUpsHint },
  ];

  return (
    <Panel title={t.settings.emailPrefs}>
      <div className="max-w-xl space-y-4">
        {rows.map((r) => (
          <div key={r.key} className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div id={`pref-${r.key}`} className="text-sm font-medium">
                {r.label}
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {r.hint}
                {saved === r.key && <span className="ms-2 text-emerald-700">{t.common.saved}</span>}
              </p>
            </div>
            <Switch checked={prefs[r.key]} disabled={pending !== null} onChange={() => toggle(r.key)} labelledBy={`pref-${r.key}`} />
          </div>
        ))}
        <ErrorText>{error}</ErrorText>
        <p className="flex items-center gap-2 border-t border-border pt-4 text-xs text-muted">
          <Bell className="size-3.5 shrink-0" /> {t.settings.inAppAlwaysOn}
        </p>
      </div>
    </Panel>
  );
}

function Switch({ checked, disabled, onChange, labelledBy }: { checked: boolean; disabled?: boolean; onChange: () => void; labelledBy: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-60",
        checked ? "justify-end bg-foreground" : "justify-start bg-black/15",
      )}
    >
      <span className="size-5 rounded-full bg-white shadow-sm" />
    </button>
  );
}

function OrgsPanel({ memberships }: { memberships: OrgMembership[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const org = await api<{ id: string }>("/organizations", { method: "POST", body: { name: name.trim() } });
      router.push(`/dashboard/org/${org.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <section id="orgs" className="scroll-mt-20 rounded-xl border border-border bg-surface">
      <div className="border-b border-border px-5 py-3.5">
        <h2 className="font-semibold">{t.settings.orgs}</h2>
      </div>
      {memberships.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">
          {locale === "ar"
            ? "لست عضوًا في أي شركة بعد. أنشئ شركة لإدارة كروت وبروفايلات فريقك."
            : "You're not part of an organization yet. Create one to manage your team's cards and profiles."}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {memberships.map((m) => {
            const inner = (
              <>
                <span
                  className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-sm font-bold text-white"
                  style={{ background: m.organization.brandColor ?? "#111" }}
                >
                  {m.organization.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.organization.logoUrl} alt="" className="size-full object-cover" />
                  ) : (
                    m.organization.name.charAt(0)
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{m.organization.name}</div>
                  <div className="ltr truncate text-xs text-muted">{m.organization.slug}</div>
                </div>
                <Badge color={m.role === "ADMIN" ? "violet" : "gray"}>{t.org.roles[m.role]}</Badge>
              </>
            );
            return (
              <li key={m.id}>
                {m.role === "ADMIN" ? (
                  <Link href={`/dashboard/org/${m.organization.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-black/[0.02]">
                    {inner}
                    <ChevronRight className="size-4 shrink-0 text-muted rtl:rotate-180" />
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-5 py-3">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={create} className="space-y-3 border-t border-border px-5 py-4">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Building2 className="size-4 text-muted" /> {t.settings.createOrg}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.settings.orgName}
            aria-label={t.settings.orgName}
            required
            minLength={2}
            maxLength={80}
            className="sm:max-w-sm"
          />
          <Button type="submit" loading={busy} disabled={name.trim().length < 2}>
            {t.settings.create}
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </form>
    </section>
  );
}
