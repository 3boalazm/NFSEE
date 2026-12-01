import { Badge, Input, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Paged } from "@/lib/types";
import { EmptyRow, FilterForm, Pager, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, humanize, nf, pageParam, param, qs } from "../_components/shared";
import { OrgActions } from "./OrgActions";

export const metadata = { title: "Organizations" };

interface AdminOrg {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  brandColor: string | null;
  contactEmail: string | null;
  createdAt: string;
  _count: { memberships: number; cards: number; contacts: number };
}

export default async function AdminOrganizationsPage(props: PageProps<"/admin/organizations">) {
  const sp = await props.searchParams;
  const q = param(sp, "q");
  const page = pageParam(sp);
  const orgs = await authedApi<Paged<AdminOrg>>(`/admin/organizations${qs({ q, page })}`);

  return (
    <div>
      <PageHeader title="Organizations" subtitle="Company workspaces. Suspending an organization blocks its workspace." />

      <FilterForm action="/admin/organizations" clearHref={q ? "/admin/organizations" : undefined}>
        <Input name="q" defaultValue={q} placeholder="Organization name…" className="w-full sm:w-72" />
      </FilterForm>

      <TableShell minWidth={860}>
        <thead>
          <tr>
            <Th>Organization</Th>
            <Th>Status</Th>
            <Th className="text-right">Members</Th>
            <Th className="text-right">Cards</Th>
            <Th className="text-right">Contacts</Th>
            <Th>Created</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {orgs.items.length === 0 && <EmptyRow colSpan={7}>No organizations found.</EmptyRow>}
          {orgs.items.map((o) => (
            <tr key={o.id} className="hover:bg-black/[0.015]">
              <Td>
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                    style={{ background: o.brandColor ?? "#111827" }}
                  >
                    {o.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="max-w-[16rem] truncate font-medium">{o.name}</div>
                    <div className="max-w-[16rem] truncate text-xs text-muted">
                      {o.slug}
                      {o.contactEmail ? ` · ${o.contactEmail}` : ""}
                    </div>
                  </div>
                </div>
              </Td>
              <Td>
                <Badge color={o.status === "ACTIVE" ? "green" : "red"}>{humanize(o.status)}</Badge>
              </Td>
              <Td className="text-right tabular-nums">{nf.format(o._count.memberships)}</Td>
              <Td className="text-right tabular-nums">{nf.format(o._count.cards)}</Td>
              <Td className="text-right tabular-nums">{nf.format(o._count.contacts)}</Td>
              <Td className="whitespace-nowrap text-xs text-muted">{fmtDate(o.createdAt, false)}</Td>
              <Td>
                <OrgActions org={{ id: o.id, name: o.name, status: o.status }} />
              </Td>
            </tr>
          ))}
        </tbody>
      </TableShell>
      <Pager basePath="/admin/organizations" params={{ q }} page={orgs.page} pageSize={orgs.pageSize} total={orgs.total} />
    </div>
  );
}
