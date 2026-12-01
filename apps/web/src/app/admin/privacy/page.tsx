import Link from "next/link";
import { Badge, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import { EmptyRow, TableShell, Td, Th } from "../_components/Table";
import { cnTab, fmtDate, humanize, nf, param, PRIVACY_STATUSES } from "../_components/shared";
import { PrivacyStatusControl } from "./PrivacyStatusControl";

export const metadata = { title: "Privacy requests" };

interface PrivacyRequest {
  id: string;
  type: "DELETE" | "CORRECT";
  email: string;
  message: string | null;
  status: (typeof PRIVACY_STATUSES)[number];
  resolvedAt: string | null;
  createdAt: string;
}

export default async function AdminPrivacyPage(props: PageProps<"/admin/privacy">) {
  const sp = await props.searchParams;
  const raw = param(sp, "status");
  const filter = raw === "ALL" ? "ALL" : PRIVACY_STATUSES.includes(raw as PrivacyRequest["status"]) ? raw! : "OPEN";
  const all = await authedApi<PrivacyRequest[]>("/admin/privacy-requests");
  const items = filter === "ALL" ? all : all.filter((r) => r.status === filter);
  const count = (s: string) => (s === "ALL" ? all.length : all.filter((r) => r.status === s).length);

  return (
    <div>
      <PageHeader
        title="Privacy requests"
        subtitle="Data deletion and correction requests submitted from the public privacy page (latest 200)."
      />

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {[...PRIVACY_STATUSES, "ALL"].map((s) => (
          <Link key={s} href={s === "OPEN" ? "/admin/privacy" : `/admin/privacy?status=${s}`} className={cnTab(filter === s)}>
            {s === "ALL" ? "All" : humanize(s)} <span className="tabular-nums opacity-70">{nf.format(count(s))}</span>
          </Link>
        ))}
      </div>

      <TableShell minWidth={820}>
        <thead>
          <tr>
            <Th>Received</Th>
            <Th>Type</Th>
            <Th>Email</Th>
            <Th>Message</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && <EmptyRow colSpan={5}>Nothing here.</EmptyRow>}
          {items.map((r) => (
            <tr key={r.id} className="hover:bg-black/[0.015]">
              <Td className="whitespace-nowrap text-xs text-muted">{fmtDate(r.createdAt)}</Td>
              <Td>
                <Badge color={r.type === "DELETE" ? "red" : "blue"}>{r.type === "DELETE" ? "Delete data" : "Correct data"}</Badge>
              </Td>
              <Td className="text-sm">
                <a href={`mailto:${r.email}`} className="hover:underline">
                  {r.email}
                </a>
                <div>
                  <Link href={`/admin/users?q=${encodeURIComponent(r.email)}`} className="text-xs text-muted hover:underline">
                    Find user →
                  </Link>
                </div>
              </Td>
              <Td className="max-w-md">
                {r.message ? <p className="whitespace-pre-wrap break-words text-sm">{r.message}</p> : <span className="text-muted">—</span>}
              </Td>
              <Td>
                <PrivacyStatusControl id={r.id} status={r.status} />
                {r.resolvedAt && <div className="mt-1 whitespace-nowrap text-[11px] text-muted">Closed {fmtDate(r.resolvedAt, false)}</div>}
              </Td>
            </tr>
          ))}
        </tbody>
      </TableShell>
    </div>
  );
}
