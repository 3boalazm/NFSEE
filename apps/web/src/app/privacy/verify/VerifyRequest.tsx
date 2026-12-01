"use client";

import { CircleCheck, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, ClientApiError, errorMessage } from "@/lib/api.client";

/**
 * Confirmation needs an explicit click: email link scanners open links automatically, so
 * verifying on page load would confirm requests nobody approved.
 */
export function VerifyRequest({ token }: { token: string }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // invalid / expired / already used: retrying the same link can't help
  const [final, setFinal] = useState(false);

  const back = (
    <Link href="/privacy" className="text-sm text-muted underline underline-offset-2 hover:text-foreground">
      {final || !token ? t.privacy.newRequest : t.privacy.backToPrivacy}
    </Link>
  );

  if (!token) {
    return (
      <div className="mt-6 space-y-4 rounded-xl border border-border bg-surface p-5">
        <p className="text-sm">{t.privacy.missingToken}</p>
        {back}
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900" role="status">
        <p className="flex gap-3 text-sm">
          <CircleCheck className="mt-0.5 size-5 shrink-0" /> {t.privacy.confirmed}
        </p>
        {back}
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-5 rounded-xl border border-border bg-surface p-5">
      <p className="flex gap-3 text-[15px] leading-relaxed text-foreground/85">
        <ShieldCheck className="mt-1 size-5 shrink-0 text-muted" /> {t.privacy.verifyBody}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-4">
        {!final && (
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await api<{ ok: boolean; type: string }>("/public/privacy-requests/verify", { method: "POST", body: { token } });
                setDone(true);
              } catch (err) {
                const invalid = err instanceof ClientApiError && err.status === 400;
                setFinal(invalid);
                setError(invalid ? t.privacy.linkInvalid : errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t.privacy.confirm}
          </Button>
        )}
        {final && back}
      </div>
    </div>
  );
}
