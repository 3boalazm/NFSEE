"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, ErrorText, Field, Input, Panel, Select, cn } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage, uploadImage } from "@/lib/api.client";
import type { Locale } from "@/lib/types";
import type { ContactOwnership, Org } from "../_lib/types";

const HEX = /^#[0-9a-fA-F]{6}$/;

interface FormState {
  name: string;
  logoUrl: string | null;
  brandColor: string;
  accentColor: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  address: string;
  defaultLocale: Locale;
  contactOwnership: ContactOwnership;
}

function fromOrg(org: Org): FormState {
  return {
    name: org.name,
    logoUrl: org.logoUrl,
    brandColor: org.brandColor ?? "#111114",
    accentColor: org.accentColor ?? "",
    contactEmail: org.contactEmail ?? "",
    contactPhone: org.contactPhone ?? "",
    website: org.website ?? "",
    address: org.address ?? "",
    defaultLocale: org.defaultLocale,
    contactOwnership: org.contactOwnership,
  };
}

export function SettingsForm({ org }: { org: Org }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() => fromOrg(org));
  const [saved, setSaved] = useState<FormState>(() => fromOrg(org));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setJustSaved(false);
  };

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      set("logoUrl", await uploadImage(file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!HEX.test(form.brandColor) || (form.accentColor && !HEX.test(form.accentColor))) {
      setError(locale === "ar" ? "أدخل الألوان بصيغة #RRGGBB" : "Enter colors as #RRGGBB");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api(`/organizations/${org.id}`, {
        method: "PATCH",
        body: {
          name: form.name.trim(),
          logoUrl: form.logoUrl,
          brandColor: form.brandColor,
          accentColor: form.accentColor || null,
          contactEmail: form.contactEmail.trim(),
          contactPhone: form.contactPhone.trim(),
          website: form.website.trim(),
          address: form.address.trim(),
          defaultLocale: form.defaultLocale,
          contactOwnership: form.contactOwnership,
        },
      });
      setSaved(form);
      setJustSaved(true);
      router.refresh(); // header logo / name / color live in the layout
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <Panel title={locale === "ar" ? "الهوية البصرية" : "Branding"}>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t.settings.orgName}>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} required minLength={2} maxLength={80} />
          </Field>

          <div className="space-y-1.5">
            <span className="text-sm font-medium">{t.org.logo}</span>
            <div className="flex items-center gap-3">
              {form.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.logoUrl} alt="" className="size-14 shrink-0 rounded-xl border border-border object-contain" />
              ) : (
                <span
                  className="flex size-14 shrink-0 items-center justify-center rounded-xl text-xl font-bold text-white"
                  style={{ background: HEX.test(form.brandColor) ? form.brandColor : "#111114" }}
                  aria-hidden
                >
                  {(form.name || "?").charAt(0).toUpperCase()}
                </span>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
              <Button type="button" variant="secondary" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
                <ImagePlus className="size-4" /> {t.editor.upload}
              </Button>
              {form.logoUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={() => set("logoUrl", null)} aria-label={t.common.remove}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          </div>

          <ColorField label={t.org.brandColor} value={form.brandColor} onChange={(v) => set("brandColor", v)} />
          <ColorField
            label={t.org.accentColor}
            value={form.accentColor}
            onChange={(v) => set("accentColor", v)}
            optional={t.common.optional}
          />
        </div>

        <div
          className="mt-5 flex items-center gap-3 rounded-xl p-4 text-white"
          style={{ background: HEX.test(form.brandColor) ? form.brandColor : "#111114" }}
          aria-hidden
        >
          <span className="text-sm font-semibold">{form.name || "—"}</span>
          {HEX.test(form.accentColor) && (
            <span className="ms-auto rounded-full px-3 py-1 text-xs font-semibold text-black" style={{ background: form.accentColor }}>
              {t.publicProfile.exchange}
            </span>
          )}
        </div>
      </Panel>

      <Panel title={t.org.officialContact}>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t.editor.email}>
            <Input type="email" dir="ltr" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} placeholder="info@company.com" />
          </Field>
          <Field label={t.editor.phone}>
            <Input type="tel" dir="ltr" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} maxLength={30} placeholder="+20 100 000 0000" />
          </Field>
          <Field label={t.editor.website}>
            <Input type="url" dir="ltr" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://company.com" />
          </Field>
          <Field label={t.editor.address}>
            <Input value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={200} />
          </Field>
          <Field label={locale === "ar" ? "اللغة الافتراضية لبروفايلات الفريق" : "Default language for team profiles"}>
            <Select value={form.defaultLocale} onChange={(e) => set("defaultLocale", e.target.value as Locale)} className="w-full">
              <option value="en">{t.common.english}</option>
              <option value="ar">{t.common.arabic}</option>
            </Select>
          </Field>
        </div>
      </Panel>

      <Panel title={t.org.contactOwnership}>
        <fieldset className="space-y-2.5">
          <legend className="sr-only">{t.org.contactOwnership}</legend>
          {(["PERSONAL", "ORGANIZATION"] as const).map((v) => (
            <label
              key={v}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-sm transition-colors",
                form.contactOwnership === v ? "border-foreground bg-black/[0.02]" : "border-border hover:bg-black/[0.02]",
              )}
            >
              <input
                type="radio"
                name="contactOwnership"
                value={v}
                checked={form.contactOwnership === v}
                onChange={() => set("contactOwnership", v)}
                className="mt-0.5 accent-current"
              />
              <span>{v === "PERSONAL" ? t.org.ownershipPersonal : t.org.ownershipOrg}</span>
            </label>
          ))}
          <p className="text-xs text-muted">
            {locale === "ar"
              ? "يُطبَّق على جهات الاتصال الجديدة. جهات الاتصال الحالية تحتفظ بملكيتها."
              : "Applies to newly collected contacts. Existing contacts keep their current owner."}
          </p>
        </fieldset>
      </Panel>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-border bg-background/90 px-4 py-3 backdrop-blur lg:mx-0 lg:rounded-xl lg:border">
        <div className="me-auto min-w-0">
          <ErrorText>{error}</ErrorText>
          {!error && (dirty || justSaved) && (
            <span className="text-sm text-muted">{dirty ? t.editor.unsaved : t.common.saved}</span>
          )}
        </div>
        {dirty && (
          <Button type="button" variant="ghost" onClick={() => { setForm(saved); setError(""); }}>
            {t.common.cancel}
          </Button>
        )}
        <Button type="submit" loading={saving} disabled={!dirty || uploading}>
          {saving ? t.common.saving : t.common.save}
        </Button>
      </div>
    </form>
  );
}

function ColorField({ label, value, onChange, optional }: { label: string; value: string; onChange: (v: string) => void; optional?: string }) {
  return (
    <Field label={label} hint={optional}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={HEX.test(value) ? value : "#ffffff"}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1"
          aria-label={label}
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          dir="ltr"
          placeholder="#RRGGBB"
          maxLength={7}
          className={cn("font-mono", value && !HEX.test(value) && "border-red-400")}
        />
      </div>
    </Field>
  );
}
