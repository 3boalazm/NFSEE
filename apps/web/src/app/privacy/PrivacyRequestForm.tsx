"use client";

import { useState } from "react";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";

export function PrivacyRequestForm({ ar }: { ar: boolean }) {
  const [type, setType] = useState("DELETE");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <p className="mt-8 rounded-xl border border-border bg-surface p-5 text-sm">
        {ar ? "تم استلام طلبك. سنتواصل معك عبر البريد." : "Request received. We'll follow up by email."}
      </p>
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
          await api("/public/privacy-requests", { method: "POST", body: { type, email, message: message || undefined } });
          setDone(true);
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label={ar ? "نوع الطلب" : "Request type"}>
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-full">
          <option value="DELETE">{ar ? "حذف بياناتي" : "Delete my data"}</option>
          <option value="CORRECT">{ar ? "تصحيح بياناتي" : "Correct my data"}</option>
        </Select>
      </Field>
      <Field label={ar ? "البريد الذي شاركته" : "Email you shared"}>
        <Input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label={ar ? "تفاصيل (اختياري)" : "Details (optional)"}>
        <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={busy}>{ar ? "إرسال الطلب" : "Send request"}</Button>
    </form>
  );
}
