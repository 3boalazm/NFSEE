"use client";

import { CreditCard, ScrollText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";

export function OrgActions({ org }: { org: { id: string; name: string; status: "ACTIVE" | "SUSPENDED" } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suspended = org.status === "SUSPENDED";

  async function toggle() {
    const q = suspended
      ? `Reactivate ${org.name}?`
      : `Suspend ${org.name}? Members lose access to the organization workspace until it is reactivated.`;
    if (!confirm(q)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/organizations/${org.id}`, { method: "PATCH", body: { status: suspended ? "ACTIVE" : "SUSPENDED" } });
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const linkCls = "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-black/5";
  return (
    <div className="min-w-[14rem] space-y-1">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant={suspended ? "secondary" : "danger"} loading={busy} onClick={toggle}>
          {suspended ? "Reactivate" : "Suspend"}
        </Button>
        <Link href={`/admin/cards?q=${encodeURIComponent(org.name)}`} className={linkCls}>
          <CreditCard className="size-4" /> Cards
        </Link>
        <Link href={`/admin/audit?organizationId=${org.id}`} className={linkCls}>
          <ScrollText className="size-4" /> Audit
        </Link>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
