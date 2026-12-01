"use client";

import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";

function suggestSlug(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

export function Onboarding({ initialStep, name }: { initialStep: "profile" | "card"; email: string; name: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [step, setStep] = useState(initialStep);
  const [form, setForm] = useState({ displayName: name ?? "", jobTitle: "", company: "", slug: "" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slug = slugTouched ? form.slug : suggestSlug(form.displayName);

  async function createProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/profiles", {
        method: "POST",
        body: {
          displayName: form.displayName,
          jobTitle: form.jobTitle || undefined,
          company: form.company || undefined,
          slug: slug.length >= 3 ? slug : undefined,
        },
      });
      setStep("card");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/cards/claim", { method: "POST", body: { code } });
      router.push("/dashboard/profile?welcome=1");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center p-5">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2 text-sm text-muted">
          <span className={step === "profile" ? "font-semibold text-foreground" : "flex items-center gap-1"}>
            {step === "card" && <CheckCircle2 className="size-4 text-emerald-600" />} 1. {t.onboarding.title}
          </span>
          <span>→</span>
          <span className={step === "card" ? "font-semibold text-foreground" : ""}>2. {t.onboarding.claimTitle}</span>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-7 shadow-sm">
          {step === "profile" ? (
            <form onSubmit={createProfile} className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold">{t.onboarding.title}</h1>
                <p className="mt-1 text-sm text-muted">{t.onboarding.subtitle}</p>
              </div>
              <Field label={t.onboarding.displayName}>
                <Input required minLength={2} maxLength={80} autoFocus value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.onboarding.jobTitle}>
                  <Input maxLength={80} value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} />
                </Field>
                <Field label={t.onboarding.company}>
                  <Input maxLength={80} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
                </Field>
              </div>
              <Field label={t.onboarding.link} hint="a-z, 0-9, -">
                <div className="ltr flex items-center rounded-lg border border-border bg-background ps-3 text-sm text-muted">
                  <span className="whitespace-nowrap">/p/</span>
                  <input
                    className="h-10 w-full bg-transparent pe-3 text-foreground outline-none"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") });
                    }}
                  />
                </div>
              </Field>
              <ErrorText>{error}</ErrorText>
              <Button type="submit" className="w-full" loading={busy}>{t.onboarding.create}</Button>
            </form>
          ) : (
            <form onSubmit={claim} className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold">{t.onboarding.claimTitle}</h1>
                <p className="mt-1 text-sm text-muted">{t.onboarding.claimSubtitle}</p>
              </div>
              <Field label={t.cards.code}>
                <Input
                  required
                  autoFocus
                  dir="ltr"
                  placeholder="XXXX-XXXX-XXXX"
                  className="text-center font-mono text-lg tracking-widest uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
              </Field>
              <ErrorText>{error}</ErrorText>
              <Button type="submit" className="w-full" loading={busy}>{t.cards.activate}</Button>
              <button type="button" className="w-full text-sm text-muted hover:underline" onClick={() => router.push("/dashboard/profile")}>
                {t.onboarding.skip}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
