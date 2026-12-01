"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";

export function AcceptInvite({ token }: { token: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Button
        className="w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ organizationId: string }>(`/invites/${encodeURIComponent(token)}/accept`, { method: "POST" });
            router.push(`/dashboard/profile?org=${r.organizationId}`);
          } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
          }
        }}
      >
        {t.org.accept}
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
