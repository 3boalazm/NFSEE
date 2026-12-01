"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";
import { useI18n } from "@/i18n/client";

export function OrgTabs({ orgId }: { orgId: string }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const base = `/dashboard/org/${orgId}`;
  const tabs = [
    { href: base, label: t.org.overview, exact: true },
    { href: `${base}/members`, label: t.org.members },
    { href: `${base}/cards`, label: t.org.cards },
    { href: `${base}/contacts`, label: t.org.contacts },
    { href: `${base}/analytics`, label: t.org.analytics },
    { href: `${base}/settings`, label: t.org.settings },
  ];
  return (
    <nav className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0" aria-label={t.nav.organization}>
      <div className="flex min-w-max gap-1 border-b border-border">
        {tabs.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "border-foreground text-foreground" : "border-transparent text-muted hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
