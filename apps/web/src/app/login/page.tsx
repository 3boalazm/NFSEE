"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { LocaleSwitch } from "@/components/LocaleSwitch";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";

function LoginForm() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ devCode?: string }>("/auth/request-otp", { method: "POST", body: { email, locale } });
      setDevCode(r.devCode ?? null);
      setStep("code");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/verify-otp", { method: "POST", body: { email, code } });
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-7 shadow-sm">
      <h1 className="text-xl font-semibold">{t.auth.title}</h1>
      <p className="mt-1 text-sm text-muted">{t.auth.subtitle}</p>
      {step === "email" ? (
        <form onSubmit={requestCode} className="mt-6 space-y-4">
          <Field label={t.auth.email}>
            <Input type="email" required autoFocus autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </Field>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" className="w-full" loading={busy}>{t.auth.sendCode}</Button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-6 space-y-4">
          <p className="text-sm">
            {t.auth.codeSent} <strong className="ltr">{email}</strong>
          </p>
          <Field label={t.auth.code}>
            <Input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              dir="ltr"
              className="text-center text-lg tracking-[0.5em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          {devCode && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {t.auth.devHint} <strong className="ltr font-mono">{devCode}</strong>
            </p>
          )}
          <ErrorText>{error}</ErrorText>
          <Button type="submit" className="w-full" loading={busy}>{t.auth.verify}</Button>
          <button type="button" className="w-full text-sm text-muted hover:underline" onClick={() => { setStep("email"); setCode(""); }}>
            {t.auth.changeEmail}
          </button>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-6 p-5">
      <div className="flex w-full max-w-sm items-center justify-between">
        <Link href="/" className="text-lg font-bold tracking-tight">NFSEE</Link>
        <LocaleSwitch />
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
