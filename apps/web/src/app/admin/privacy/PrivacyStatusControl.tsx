"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, ErrorText, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api.client";
import { humanize, PRIVACY_STATUSES, STATUS_COLOR } from "../_components/shared";

export function PrivacyStatusControl({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    if (next === value) return;
    if (next !== "OPEN" && !confirm(`Mark this request as ${humanize(next).toLowerCase()}? Make sure the requester has been handled first.`)) return;
    const prev = value;
    setValue(next);
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/privacy-requests/${id}`, { method: "PATCH", body: { status: next } });
      router.refresh();
    } catch (e) {
      setValue(prev);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-[10rem] flex-col items-start gap-1.5">
      <Badge color={STATUS_COLOR[value] ?? "gray"}>{humanize(value)}</Badge>
      <Select value={value} disabled={busy} onChange={(e) => change(e.target.value)} className="h-8 text-xs" aria-label="Change status">
        {PRIVACY_STATUSES.map((s) => (
          <option key={s} value={s}>
            {humanize(s)}
          </option>
        ))}
      </Select>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
