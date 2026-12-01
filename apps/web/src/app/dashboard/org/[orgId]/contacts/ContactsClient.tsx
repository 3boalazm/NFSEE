"use client";

import { Download, Search, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge, Button, CONTACT_STATUS_COLOR, EmptyState, Input, Select, cn } from "@/components/ui";
import { formatDate, formatNumber, useI18n } from "@/i18n/client";
import type { Contact, ContactStatus, Paged } from "@/lib/types";

const STATUSES: ContactStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "FOLLOW_UP", "ARCHIVED"];

export function ContactsClient({
  orgId,
  data,
  filters,
  members,
}: {
  orgId: string;
  data: Paged<Contact>;
  filters: { q: string; status: string; owner: string };
  members: { userId: string; name: string; removed: boolean }[];
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(filters.q);
  const [syncedQ, setSyncedQ] = useState(filters.q);
  if (syncedQ !== filters.q) {
    // URL changed (back/forward or another filter): keep the search box in sync
    setSyncedQ(filters.q);
    setQ(filters.q);
  }

  const base = `/dashboard/org/${orgId}/contacts`;
  function go(next: Partial<{ q: string; status: string; owner: string; page: number }>) {
    const merged = { ...filters, page: 1, ...next };
    const qs = new URLSearchParams();
    if (merged.q) qs.set("q", merged.q);
    if (merged.status) qs.set("status", merged.status);
    if (merged.owner) qs.set("owner", merged.owner);
    if (merged.page > 1) qs.set("page", String(merged.page));
    const s = qs.toString();
    start(() => router.push(s ? `${base}?${s}` : base, { scroll: false }));
  }

  const exportQs = new URLSearchParams({ scope: "org", organizationId: orgId });
  if (filters.q) exportQs.set("q", filters.q);
  if (filters.status) exportQs.set("status", filters.status);
  if (filters.owner) exportQs.set("ownerUserId", filters.owner);

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: q.trim() });
          }}
        >
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onBlur={() => q.trim() !== filters.q && go({ q: q.trim() })}
            placeholder={t.contacts.searchPh}
            aria-label={t.common.search}
            className="ps-9"
          />
        </form>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={filters.status} onChange={(e) => go({ status: e.target.value })} aria-label={t.contacts.status} className="min-w-0">
            <option value="">{`${t.contacts.status}: ${t.common.all}`}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.contacts.statusLabels[s]}
              </option>
            ))}
          </Select>
          <Select value={filters.owner} onChange={(e) => go({ owner: e.target.value })} aria-label={t.contacts.owner} className="min-w-0">
            <option value="">{`${t.contacts.owner}: ${t.common.all}`}</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.removed ? `${m.name} (${t.org.removed})` : m.name}
              </option>
            ))}
          </Select>
          <a
            href={`/api/contacts/export?${exportQs.toString()}`}
            className="col-span-2 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-black/[0.03]"
          >
            <Download className="size-4" /> {t.contacts.exportCsv}
          </a>
        </div>
      </div>

      <div className={cn("rounded-xl border border-border bg-surface transition-opacity", pending && "opacity-60")}>
        {data.items.length === 0 ? (
          <EmptyState icon={<Users className="size-8" />} title={t.contacts.empty} />
        ) : (
          <>
            {/* mobile: stacked rows */}
            <ul className="divide-y divide-border md:hidden">
              {data.items.map((c) => (
                <li key={c.id}>
                  <Link href={`/dashboard/contacts/${c.id}`} className="block px-4 py-3 hover:bg-black/[0.02]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{c.fullName}</span>
                      <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
                    </div>
                    <div className="truncate text-xs text-muted">{[c.position, c.company].filter(Boolean).join(" · ") || "—"}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span>
                        {t.contacts.owner}: {c.owner?.name ?? c.owner?.email ?? "—"}
                      </span>
                      <span>{formatDate(c.createdAt, locale)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {/* desktop: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-start text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.name}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.email}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.owner}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.source}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.status}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t.contacts.date}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((c) => (
                    <tr key={c.id} className="relative hover:bg-black/[0.02]">
                      <td className="px-4 py-3">
                        <Link href={`/dashboard/contacts/${c.id}`} className="font-medium after:absolute after:inset-0">
                          {c.fullName}
                        </Link>
                        <div className="max-w-56 truncate text-xs text-muted">{[c.position, c.company].filter(Boolean).join(" · ") || "—"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="ltr max-w-56 truncate text-start">{c.email ?? "—"}</div>
                        {c.phone && <div className="ltr text-start text-xs text-muted">{c.phone}</div>}
                      </td>
                      <td className="px-4 py-3">{c.owner?.name ?? <span className="ltr">{c.owner?.email}</span>}</td>
                      <td className="px-4 py-3 text-muted">{t.contacts.sourceLabels[c.source]}</td>
                      <td className="px-4 py-3">
                        <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(c.createdAt, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>
          {formatNumber(data.total, locale)} {t.nav.contacts}
        </span>
        {pages > 1 && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={data.page <= 1 || pending} onClick={() => go({ page: data.page - 1 })}>
              {t.common.back}
            </Button>
            <span>
              {t.common.page} {formatNumber(data.page, locale)} {t.common.of} {formatNumber(pages, locale)}
            </span>
            <Button variant="secondary" size="sm" disabled={data.page >= pages || pending} onClick={() => go({ page: data.page + 1 })}>
              {t.common.next}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
