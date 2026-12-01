import Link from "next/link";
import { Badge, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import { EmptyRow, TableShell, Td, Th } from "../_components/Table";
import {
  cnTab,
  fmtDate,
  humanize,
  nf,
  param,
  PRIVACY_STATUSES,
  type PrivacyRequest,
  requestTime,
  STATUS_COLOR,
} from "../_components/shared";
import { PrivacyReview } from "./PrivacyReview";

export const metadata = { title: "Privacy requests" };

const TARGET_DAYS = 30;
const DAY = 86_400_000;

function plural(n: number, one: string, many = `${one}s`) {
  return `${nf.format(n)} ${n === 1 ? one : many}`;
}

function resolutionSummary(r: PrivacyRequest): string | null {
  const res = r.resolution;
  if (!res || r.status === "REJECTED") return null;
  const owners = res.owners ?? 0;
  if (r.type === "DELETE") {
    return `Deleted ${plural(res.contacts ?? 0, "contact")}, redacted ${plural(res.exchanges ?? 0, "exchange")}, anonymized ${plural(
      res.consents ?? 0,
      "consent",
    )}; ${plural(owners, "owner")} notified.`;
  }
  return `${plural(owners, "owner")} asked to correct ${plural(res.contacts ?? 0, "contact")}.`;
}

export default async function AdminPrivacyPage(props: PageProps<"/admin/privacy">) {
  const sp = await props.searchParams;
  const raw = param(sp, "status");
  const filter = raw === "ALL" ? "ALL" : PRIVACY_STATUSES.includes(raw as PrivacyRequest["status"]) ? raw! : "OPEN";
  const all = await authedApi<PrivacyRequest[]>("/admin/privacy-requests");
  const items = filter === "ALL" ? all : all.filter((r) => r.status === filter);
  const count = (s: string) => (s === "ALL" ? all.length : all.filter((r) => r.status === s).length);
  const now = requestTime();

  return (
    <div>
      <PageHeader
        title="Privacy requests"
        subtitle={`Data deletion and correction requests from the public privacy page (latest 200). Respond within ${TARGET_DAYS} days of the requester confirming their email.`}
      />

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {[...PRIVACY_STATUSES, "ALL"].map((s) => (
          <Link key={s} href={s === "OPEN" ? "/admin/privacy" : `/admin/privacy?status=${s}`} className={cnTab(filter === s)}>
            {s === "ALL" ? "All" : humanize(s)} <span className="tabular-nums opacity-70">{nf.format(count(s))}</span>
          </Link>
        ))}
      </div>

      <TableShell minWidth={980}>
        <thead>
          <tr>
            <Th>Received</Th>
            <Th>Type</Th>
            <Th>Requester</Th>
            <Th>Message</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && <EmptyRow colSpan={6}>Nothing here.</EmptyRow>}
          {items.map((r) => {
            const summary = resolutionSummary(r);
            const note = r.resolution?.note;
            const dueAt = r.verifiedAt ? new Date(r.verifiedAt).getTime() + TARGET_DAYS * DAY : null;
            const daysLeft = dueAt !== null ? Math.ceil((dueAt - now) / DAY) : null;
            return (
              <tr key={r.id} className="hover:bg-black/[0.015]">
                <Td className="whitespace-nowrap text-xs text-muted">{fmtDate(r.createdAt)}</Td>
                <Td>
                  <Badge color={r.type === "DELETE" ? "red" : "blue"}>{r.type === "DELETE" ? "Delete data" : "Correct data"}</Badge>
                </Td>
                <Td className="text-sm">
                  <a href={`mailto:${r.email}`} className="break-all hover:underline">
                    {r.email}
                  </a>
                  {r.phone && <div className="font-mono text-xs text-muted">{r.phone}</div>}
                  <div className="mt-1">
                    {r.verifiedAt ? (
                      <Badge color="green">Email confirmed</Badge>
                    ) : (
                      <Badge color="amber">Waiting for requester to confirm email</Badge>
                    )}
                  </div>
                  <Link href={`/admin/users?q=${encodeURIComponent(r.email)}`} className="mt-1 inline-block text-xs text-muted hover:underline">
                    Find user →
                  </Link>
                </Td>
                <Td className="max-w-md">
                  {r.message ? <p className="whitespace-pre-wrap break-words text-sm">{r.message}</p> : <span className="text-muted">—</span>}
                </Td>
                <Td className="max-w-xs">
                  <Badge color={STATUS_COLOR[r.status] ?? "gray"}>{humanize(r.status)}</Badge>
                  {r.status === "OPEN" && daysLeft !== null && (
                    <div className={`mt-1 whitespace-nowrap text-[11px] ${daysLeft < 0 ? "font-medium text-red-600" : daysLeft <= 7 ? "text-amber-700" : "text-muted"}`}>
                      {daysLeft < 0 ? `Overdue by ${plural(-daysLeft, "day")}` : `Due in ${plural(daysLeft, "day")}`}
                    </div>
                  )}
                  {r.resolvedAt && <div className="mt-1 whitespace-nowrap text-[11px] text-muted">Closed {fmtDate(r.resolvedAt, false)}</div>}
                  {summary && <p className="mt-1 text-xs">{summary}</p>}
                  {note && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">Note: {note}</p>}
                </Td>
                <Td>{r.status === "OPEN" && <div className="flex justify-end"><PrivacyReview request={r} /></div>}</Td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>
    </div>
  );
}
