"use client";

import { ScrollText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";

interface Props {
  user: { id: string; email: string; status: "ACTIVE" | "SUSPENDED"; isPlatformAdmin: boolean };
  isSelf: boolean;
}

export function UserActions({ user, isSelf }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"status" | "admin" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function patch(kind: "status" | "admin", body: Record<string, unknown>, question: string) {
    if (!confirm(question)) return;
    setBusy(kind);
    setError(null);
    try {
      await api(`/admin/users/${user.id}`, { method: "PATCH", body });
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const suspended = user.status === "SUSPENDED";

  return (
    <div className="min-w-[14rem] space-y-1">
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant={suspended ? "secondary" : "danger"}
          loading={busy === "status"}
          disabled={isSelf && !suspended}
          title={isSelf ? "You cannot suspend yourself" : undefined}
          onClick={() =>
            patch(
              "status",
              { status: suspended ? "ACTIVE" : "SUSPENDED" },
              suspended
                ? `Reactivate ${user.email}? They will be able to sign in again.`
                : `Suspend ${user.email}? All of their sessions will be revoked and they will not be able to sign in.`,
            )
          }
        >
          {suspended ? "Reactivate" : "Suspend"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          loading={busy === "admin"}
          disabled={isSelf && user.isPlatformAdmin}
          title={isSelf ? "You cannot demote yourself" : undefined}
          onClick={() =>
            patch(
              "admin",
              { isPlatformAdmin: !user.isPlatformAdmin },
              user.isPlatformAdmin
                ? `Remove platform admin rights from ${user.email}?`
                : `Grant platform admin rights to ${user.email}? They will get full access to this console, including all customer data.`,
            )
          }
        >
          {user.isPlatformAdmin ? "Remove admin" : "Make admin"}
        </Button>
        <Link
          href={`/admin/audit?entityType=user&entityId=${user.id}`}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-black/5"
        >
          <ScrollText className="size-4" /> Audit
        </Link>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
