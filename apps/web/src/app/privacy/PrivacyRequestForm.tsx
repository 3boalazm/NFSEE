"use client";

import { MailCheck } from "lucide-react";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";

export function PrivacyRequestForm() {
  const { t, locale } = useI18n();
  const [type, setType] = useState<"DELETE" | "CORRECT">("DELETE");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ devVerifyUrl?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <div className="mt-8 flex gap-3 rounded-xl border border-border bg-surface p-5 text-sm" role="status">
        <MailCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" />
        <div className="space-y-2">
          <p>{t.privacy.checkEmail}</p>
          {done.devVerifyUrl && (
            <a href={done.devVerifyUrl} className="inline-block text-xs text-muted underline underline-offset-2 hover:text-foreground">
              {t.privacy.devLink}
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <form
      className="mt-8 space-y-4 rounded-xl border border-border bg-surface p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await api<{ ok: boolean; devVerifyUrl?: string }>("/public/privacy-requests", {
            method: "POST",
            body: {
              type,
              email: email.trim(),
              ...(phone.trim() ? { phone: phone.trim() } : {}),
              ...(message.trim() ? { message: message.trim() } : {}),
              locale,
            },
          });
          setDone({ devVerifyUrl: r?.devVerifyUrl });
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label={t.privacy.requestType}>
        <Select value={type} onChange={(e) => setType(e.target.value as "DELETE" | "CORRECT")} className="w-full">
          <option value="DELETE">{t.privacy.deleteData}</option>
          <option value="CORRECT">{t.privacy.correctData}</option>
        </Select>
      </Field>
      <Field label={t.privacy.email}>
        <Input type="email" required dir="ltr" maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="text-start" />
      </Field>
      <Field label={t.privacy.phone}>
        <Input type="tel" dir="ltr" maxLength={40} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="text-start" />
      </Field>
      <Field label={t.privacy.details}>
        <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={busy}>
        {t.privacy.send}
      </Button>
    </form>
  );
}
