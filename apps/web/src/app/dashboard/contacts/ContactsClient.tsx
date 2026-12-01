"use client";

import { ChevronLeft, ChevronRight, Download, Plus, Search, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Badge, Button, CONTACT_STATUS_COLOR, EmptyState, Input, PageHeader, Select, cn } from "@/components/ui";
import { formatDate, formatNumber, useI18n } from "@/i18n/client";
import type { Contact, Paged } from "@/lib/types";
import { AddContactModal } from "./AddContactModal";
import { type ContactFilters, FOLLOW_UPS, SOURCES, STATUSES, filtersToQuery } from "./filters";

type ListData = Paged<Contact> & { tags: string[] };

function followUpState(d: string | null) {
  if (!d) return null;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const at = new Date(d);
  if (at < startOfToday) return "overdue";
  if (at <= endOfToday) return "today";
  return "upcoming";
}

export function FollowUpText({ value }: { value: string | null }) {
  const { locale } = useI18n();
  const state = followUpState(value);
  if (!state) return <span className="text-muted">—</span>;
  return (
    <span
      className={cn(
        "text-xs font-medium",
        state === "overdue" ? "text-red-600" : state === "today" ? "text-amber-700" : "text-foreground/80",
      )}
    >
      {formatDate(value, locale, { day: "numeric", month: "short" })}
    </span>
  );
}

export function ContactsClient({ data, filters }: { data: ListData; filters: ContactFilters }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  const [addOpen, setAddOpen] = useState(false);
  const lastPushedQ = useRef(filters.q);

  // Keep the search box in sync when the URL changes from outside (back/forward, links).
  useEffect(() => {
    if (filters.q !== lastPushedQ.current) {
      lastPushedQ.current = filters.q;
      setQ(filters.q);
    }
  }, [filters.q]);

  function navigate(next: Partial<ContactFilters>, mode: "push" | "replace" = "push") {
    const merged: ContactFilters = { ...filters, q, ...next };
    // any filter change resets to page 1 unless the page itself is what changed
    if (!("page" in next)) merged.page = 1;
    const qs = filtersToQuery(merged);
    const url = qs ? `${pathname}?${qs}` : pathname;
    startTransition(() => {
      if (mode === "replace") router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    });
  }

  // Debounced search
  useEffect(() => {
    if (q === filters.q) return;
    const id = setTimeout(() => {
      lastPushedQ.current = q;
      navigate({ q }, "replace");
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const exportQs = filtersToQuery({ ...filters, q }, { withPage: false });
  const hasFilters = !!(filters.q || filters.status || filters.source || filters.tag || filters.followUp);
  const tagOptions = filters.tag && !data.tags.includes(filters.tag) ? [filters.tag, ...data.tags] : data.tags;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.contacts.title}
        subtitle={`${formatNumber(data.total, locale)} ${locale === "ar" ? "جهة اتصال" : data.total === 1 ? "contact" : "contacts"}`}
        actions={
          <>
            <a
              href={`/api/contacts/export?format=csv${exportQs ? `&${exportQs}` : ""}`}
              download
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-black/[0.03]"
            >
              <Download className="size-4" /> {t.contacts.exportCsv}
            </a>
            <a
              href={`/api/contacts/export?format=vcf${exportQs ? `&${exportQs}` : ""}`}
              download
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-black/[0.03]"
            >
              <Download className="size-4" /> {t.contacts.exportVcf}
            </a>
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> {t.contacts.add}
            </Button>
          </>
        }
      />

      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.contacts.searchPh}
            aria-label={t.common.search}
            className="ps-9"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Select aria-label={t.contacts.status} value={filters.status} onChange={(e) => navigate({ status: e.target.value as ContactFilters["status"] })}>
            <option value="">{t.contacts.status}: {t.common.all}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.contacts.statusLabels[s]}
              </option>
            ))}
          </Select>
          <Select aria-label={t.contacts.source} value={filters.source} onChange={(e) => navigate({ source: e.target.value as ContactFilters["source"] })}>
            <option value="">{t.contacts.source}: {t.common.all}</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {t.contacts.sourceLabels[s]}
              </option>
            ))}
          </Select>
          <Select aria-label={t.contacts.tags} value={filters.tag} onChange={(e) => navigate({ tag: e.target.value })}>
            <option value="">{t.contacts.tags}: {t.common.all}</option>
            {tagOptions.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </Select>
          <Select aria-label={t.contacts.followUp} value={filters.followUp} onChange={(e) => navigate({ followUp: e.target.value as ContactFilters["followUp"] })}>
            <option value="">{t.contacts.followUp}: {t.common.all}</option>
            {FOLLOW_UPS.map((f) => (
              <option key={f} value={f}>
                {f === "due" ? t.contacts.dueOnly : f === "upcoming" ? t.contacts.upcoming : t.contacts.noFollowUp}
              </option>
            ))}
          </Select>
          <Select
            aria-label={locale === "ar" ? "الترتيب" : "Sort"}
            value={filters.sort}
            onChange={(e) => navigate({ sort: e.target.value as ContactFilters["sort"] })}
            className="col-span-2 md:col-span-1"
          >
            <option value="newest">{t.contacts.sortNewest}</option>
            <option value="oldest">{t.contacts.sortOldest}</option>
            <option value="name">{t.contacts.sortName}</option>
            <option value="followUp">{t.contacts.sortFollowUp}</option>
          </Select>
        </div>
        {hasFilters && (
          <button
            type="button"
            className="text-xs font-medium text-muted hover:underline"
            onClick={() => {
              lastPushedQ.current = "";
              setQ("");
              startTransition(() => router.push(filters.sort !== "newest" ? `${pathname}?sort=${filters.sort}` : pathname, { scroll: false }));
            }}
          >
            {locale === "ar" ? "مسح الفلاتر" : "Clear filters"}
          </button>
        )}
      </div>

      <div className={cn("rounded-xl border border-border bg-surface transition-opacity", pending && "opacity-60")} aria-busy={pending}>
        {data.items.length === 0 ? (
          <EmptyState
            icon={<Users className="size-8" />}
            title={t.contacts.empty}
            action={
              !hasFilters ? (
                <Button onClick={() => setAddOpen(true)}>
                  <Plus className="size-4" /> {t.contacts.add}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs font-medium text-muted">
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.name}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.company}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.position}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.email}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.source}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.date}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.status}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.contacts.followUp}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => router.push(`/dashboard/contacts/${c.id}`)}
                      className="cursor-pointer hover:bg-black/[0.02]"
                    >
                      <td className="max-w-56 px-4 py-3">
                        <Link href={`/dashboard/contacts/${c.id}`} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {c.fullName}
                        </Link>
                        {c.tags.length > 0 && (
                          <div className="mt-0.5 truncate text-xs text-muted">
                            {c.tags.map((tag) => (
                              <bdi key={tag} className="me-1.5">#{tag}</bdi>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="max-w-40 truncate px-4 py-3">{c.company ?? <span className="text-muted">—</span>}</td>
                      <td className="max-w-40 truncate px-4 py-3">{c.position ?? <span className="text-muted">—</span>}</td>
                      <td className="max-w-52 truncate px-4 py-3">
                        {c.email ? <span className="ltr">{c.email}</span> : <span className="text-muted">—</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{t.contacts.sourceLabels[c.source]}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(c.createdAt, locale)}</td>
                      <td className="px-4 py-3">
                        <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <FollowUpText value={c.followUpAt} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-border md:hidden">
              {data.items.map((c) => (
                <li key={c.id}>
                  <Link href={`/dashboard/contacts/${c.id}`} className="block px-4 py-3 hover:bg-black/[0.02]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{c.fullName}</div>
                        <div className="truncate text-xs text-muted">{[c.position, c.company].filter(Boolean).join(" · ") || "—"}</div>
                        {c.email && <div className="ltr truncate text-xs text-muted">{c.email}</div>}
                      </div>
                      <Badge color={CONTACT_STATUS_COLOR[c.status]}>{t.contacts.statusLabels[c.status]}</Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span>{t.contacts.sourceLabels[c.source]}</span>
                      <span>{formatDate(c.createdAt, locale)}</span>
                      {c.followUpAt && (
                        <span>
                          {t.contacts.followUp}: <FollowUpText value={c.followUpAt} />
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {data.total > data.pageSize && (
        <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t.common.page}>
          <Button
            variant="secondary"
            size="sm"
            disabled={data.page <= 1 || pending}
            onClick={() => navigate({ page: data.page - 1 })}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" /> <span className="hidden sm:inline">{locale === "ar" ? "السابق" : "Previous"}</span>
          </Button>
          <span className="text-muted">
            {t.common.page} {formatNumber(data.page, locale)} {t.common.of} {formatNumber(totalPages, locale)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={data.page >= totalPages || pending}
            onClick={() => navigate({ page: data.page + 1 })}
          >
            <span className="hidden sm:inline">{t.common.next}</span> <ChevronRight className="size-4 rtl:rotate-180" />
          </Button>
        </nav>
      )}

      <AddContactModal open={addOpen} onClose={() => setAddOpen(false)} onCreated={() => router.refresh()} />
    </div>
  );
}
