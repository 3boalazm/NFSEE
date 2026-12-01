import Link from "next/link";
import { Badge, Input, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Me, Paged } from "@/lib/types";
import { EmptyRow, FilterForm, Pager, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, humanize, nf, pageParam, param, qs } from "../_components/shared";
import { UserActions } from "./UserActions";

export const metadata = { title: "Users" };

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  status: "ACTIVE" | "SUSPENDED";
  isPlatformAdmin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  _count: { ownedCards: number; contacts: number; profiles: number };
  memberships: { role: string; organization: { name: string } }[];
}

export default async function AdminUsersPage(props: PageProps<"/admin/users">) {
  const sp = await props.searchParams;
  const q = param(sp, "q");
  const page = pageParam(sp);
  const [me, users] = await Promise.all([authedApi<Me>("/me"), authedApi<Paged<AdminUser>>(`/admin/users${qs({ q, page })}`)]);

  return (
    <div>
      <PageHeader title="Users" subtitle="Every account on the platform. Suspending a user signs them out everywhere." />

      <FilterForm action="/admin/users" clearHref={q ? "/admin/users" : undefined}>
        <Input name="q" defaultValue={q} placeholder="Email or name…" className="w-full sm:w-72" />
      </FilterForm>

      <TableShell minWidth={960}>
        <thead>
          <tr>
            <Th>User</Th>
            <Th>Status</Th>
            <Th>Organizations</Th>
            <Th className="text-right">Cards</Th>
            <Th className="text-right">Profiles</Th>
            <Th className="text-right">Contacts</Th>
            <Th>Joined / last login</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {users.items.length === 0 && <EmptyRow colSpan={8}>No users found.</EmptyRow>}
          {users.items.map((u) => (
            <tr key={u.id} className="hover:bg-black/[0.015]">
              <Td>
                <div className="max-w-[16rem] truncate font-medium">{u.name ?? "—"}</div>
                <div className="max-w-[16rem] truncate text-xs text-muted">{u.email}</div>
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  <Badge color={u.status === "ACTIVE" ? "green" : "red"}>{humanize(u.status)}</Badge>
                  {u.isPlatformAdmin && <Badge color="violet">Platform admin</Badge>}
                  {u.id === me.id && <Badge color="blue">You</Badge>}
                </div>
              </Td>
              <Td>
                {u.memberships.length === 0 ? (
                  <span className="text-muted">—</span>
                ) : (
                  <ul className="space-y-0.5 text-xs">
                    {u.memberships.map((m, i) => (
                      <li key={i} className="max-w-[14rem] truncate">
                        {m.organization.name} <span className="text-muted">· {humanize(m.role)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Td>
              <Td className="text-right tabular-nums">
                {u._count.ownedCards > 0 ? (
                  <Link href={`/admin/cards${qs({ q: u.email })}`} className="hover:underline">
                    {nf.format(u._count.ownedCards)}
                  </Link>
                ) : (
                  0
                )}
              </Td>
              <Td className="text-right tabular-nums">{nf.format(u._count.profiles)}</Td>
              <Td className="text-right tabular-nums">{nf.format(u._count.contacts)}</Td>
              <Td className="whitespace-nowrap text-xs text-muted">
                <div>{fmtDate(u.createdAt, false)}</div>
                <div>{u.lastLoginAt ? fmtDate(u.lastLoginAt) : "Never signed in"}</div>
              </Td>
              <Td>
                <UserActions user={{ id: u.id, email: u.email, status: u.status, isPlatformAdmin: u.isPlatformAdmin }} isSelf={u.id === me.id} />
              </Td>
            </tr>
          ))}
        </tbody>
      </TableShell>
      <Pager basePath="/admin/users" params={{ q }} page={users.page} pageSize={users.pageSize} total={users.total} />
    </div>
  );
}
