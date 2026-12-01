"use client";

import { CheckCircle2, X } from "lucide-react";
import { useState } from "react";
import { dictionaries } from "@/i18n/dictionaries";
import type { PublicProfile } from "@/lib/types";
import type { ResolvedTheme } from "./theme";

export function ExchangeSheet({
  profile,
  source,
  theme: th,
  vcfHref,
  onClose,
}: {
  profile: PublicProfile;
  source: string;
  theme: ResolvedTheme;
  vcfHref: string;
  onClose: () => void;
}) {
  const t = dictionaries[profile.locale];
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", company: "", position: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.email.trim() && !form.phone.trim()) {
      setError(t.exchange.needOne);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/public/contact-exchanges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: profile.slug, source, consent, locale: profile.locale, ...form }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(Array.isArray(body.message) ? body.message.join(", ") : body.message ?? t.common.error);
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = { background: th.dark ? "#0f0f16" : "#fff", color: th.fg, borderColor: th.border, borderRadius: "10px" };
  const inputCls = "h-11 w-full border px-3 text-[15px] outline-none focus:ring-2";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        dir={profile.locale === "ar" ? "rtl" : "ltr"}
        className="animate-sheet max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-3xl p-5 shadow-2xl sm:rounded-3xl"
        style={{ background: th.bg, color: th.fg, fontFamily: th.fontFamily }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {done ? t.exchange.successTitle : `${t.exchange.title} ${profile.displayName.split(" ")[0]}`}
            </h2>
            {!done && <p className="text-sm" style={{ color: th.muted }}>{t.publicProfile.exchangeHint}</p>}
          </div>
          <button onClick={onClose} aria-label={t.common.close} className="rounded-full p-1.5 hover:bg-black/10">
            <X className="size-5" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 py-2 text-center">
            <CheckCircle2 className="mx-auto size-12" style={{ color: th.primary }} />
            <p className="text-[15px]">
              <strong>{profile.displayName}</strong> {t.exchange.successBody}
            </p>
            <a
              href={vcfHref}
              className="flex h-12 w-full items-center justify-center text-sm font-semibold"
              style={{ background: th.primary, color: th.primaryFg, borderRadius: th.radius }}
            >
              {t.exchange.saveTheirs}
            </a>
            <button onClick={onClose} className="text-sm underline" style={{ color: th.muted }}>
              {t.common.close}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t.exchange.fullName}</span>
              <input required minLength={2} maxLength={120} autoComplete="name" placeholder={t.exchange.fullNamePh} value={form.fullName} onChange={set("fullName")} className={inputCls} style={inputStyle} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t.exchange.email}</span>
              <input type="email" autoComplete="email" inputMode="email" dir="ltr" placeholder="name@company.com" value={form.email} onChange={set("email")} className={inputCls} style={inputStyle} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t.exchange.phone}</span>
              <input type="tel" autoComplete="tel" inputMode="tel" dir="ltr" placeholder="+20 …" value={form.phone} onChange={set("phone")} className={inputCls} style={inputStyle} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t.exchange.company} <span style={{ color: th.muted }} className="font-normal">· {t.common.optional}</span></span>
                <input autoComplete="organization" value={form.company} onChange={set("company")} className={inputCls} style={inputStyle} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t.exchange.position}</span>
                <input autoComplete="organization-title" value={form.position} onChange={set("position")} className={inputCls} style={inputStyle} />
              </label>
            </div>
            {/* honeypot — hidden from people, bots fill it */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} className="hidden" aria-hidden="true" />

            <label className="flex items-start gap-2.5 pt-1 text-sm leading-snug">
              <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0" style={{ accentColor: th.primary }} />
              <span>{t.exchange.consent}</span>
            </label>

            {error && <p className="text-sm text-red-500">{error}</p>}

            <button
              type="submit"
              disabled={busy || !consent}
              className="flex h-12 w-full items-center justify-center text-sm font-semibold disabled:opacity-50"
              style={{ background: th.primary, color: th.primaryFg, borderRadius: th.radius }}
            >
              {busy ? t.exchange.sending : t.exchange.submit}
            </button>
            <p className="text-center text-xs" style={{ color: th.muted }}>
              {t.exchange.privacyNote}{" "}
              <a href="/privacy" className="underline">{t.exchange.privacyLink}</a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
