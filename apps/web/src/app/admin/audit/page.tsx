import Link from "next/link";
import { Input, PageHeader, Select } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Paged } from "@/lib/types";
import { EmptyRow, FilterForm, Pager, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, pageParam, param, qs } from "../_components/shared";

export const metadata = { title: "Audit logs" };

const ENTITY_TYPES = ["card", "card_batch", "contact", "invite", "membership", "organization", "profile", "user"];

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  organizationId: string | null;
  meta: unknown;
  ip: string | null;
  createdAt: string;
  actor: { email: string } | null;
  organization: { name: string } | null;
}

function compactJson(v: unknown): string {
  if (v === null || v === undefined) return "";
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export default async function AdminAuditPage(props: PageProps<"/admin/audit">) {
  const sp = await props.searchParams;
  const filters = {
    action: param(sp, "action"),
    entityType: param(sp, "entityType"),
    entityId: param(sp, "entityId"),
    organizationId: param(sp, "organizationId"),
  };
  const page = pageParam(sp);
  const logs = await authedApi<Paged<AuditItem>>(`/admin/audit-logs${qs({ ...filters, page })}`);
  const anyFilter = Object.values(filters).some(Boolean);
  const knownType = !filters.entityType || ENTITY_TYPES.includes(filters.entityType);

  return (
    <div>
      <PageHeader title="Audit logs" subtitle="Security-relevant actions across the platform, newest first." />

      <FilterForm action="/admin/audit" clearHref={anyFilter ? "/admin/audit" : undefined}>
        <Input name="action" defaultValue={filters.action} placeholder="Action prefix, e.g. card." className="w-full sm:w-52" />
        <Select name="entityType" defaultValue={filters.entityType ?? ""} className="w-full sm:w-44">
          <option value="">All entity types</option>
          {!knownType && <option value={filters.entityType}>{filters.entityType}</option>}
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <Input name="entityId" defaultValue={filters.entityId} placeholder="Entity ID" className="w-full font-mono sm:w-56" />
        <Input name="organizationId" defaultValue={filters.organizationId} placeholder="Organization ID" className="w-full font-mono sm:w-56" />
      </FilterForm>

      <TableShell minWidth={1000}>
        <thead>
          <tr>
            <Th>Time</Th>
            <Th>Action</Th>
            <Th>Entity</Th>
            <Th>Actor</Th>
            <Th>Organization</Th>
            <Th>Details</Th>
            <Th>IP</Th>
          </tr>
        </thead>
        <tbody>
          {logs.items.length === 0 && <EmptyRow colSpan={7}>No audit entries match these filters.</EmptyRow>}
          {logs.items.map((l) => {
            const meta = compactJson(l.meta);
            return (
              <tr key={l.id} className="hover:bg-black/[0.015]">
                <Td className="whitespace-nowrap text-xs text-muted">{fmtDate(l.createdAt)}</Td>
                <Td>
                  <Link href={`/admin/audit${qs({ action: l.action })}`} className="whitespace-nowrap font-mono text-xs font-medium hover:underline">
                    {l.action}
                  </Link>
                </Td>
                <Td>
                  <div className="text-xs">{l.entityType}</div>
                  {l.entityId && (
                    <Link
                      href={`/admin/audit${qs({ entityType: l.entityType, entityId: l.entityId })}`}
                      className="font-mono text-[11px] text-muted hover:underline"
                      title="Show this entity's trail"
                    >
                      {l.entityId}
                    </Link>
                  )}
                </Td>
                <Td className="max-w-[14rem] truncate text-xs">{l.actor?.email ?? <span className="text-muted">system</span>}</Td>
                <Td className="text-xs">
                  {l.organization ? (
                    <Link href={`/admin/audit${qs({ organizationId: l.organizationId })}`} className="hover:underline">
                      {l.organization.name}
                    </Link>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
                <Td>
                  {meta && meta !== "{}" ? (
                    meta.length > 80 ? (
                      <details className="max-w-xs">
                        <summary className="cursor-pointer truncate font-mono text-[11px] text-muted">{meta.slice(0, 80)}…</summary>
                        <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-black/[0.04] p-2 font-mono text-[11px]">{meta}</pre>
                      </details>
                    ) : (
                      <code className="break-all rounded bg-black/[0.04] px-1.5 py-0.5 font-mono text-[11px]">{meta}</code>
                    )
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap font-mono text-[11px] text-muted">{l.ip ?? "—"}</Td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>
      <Pager basePath="/admin/audit" params={filters} page={logs.page} pageSize={logs.pageSize} total={logs.total} />
    </div>
  );
}
