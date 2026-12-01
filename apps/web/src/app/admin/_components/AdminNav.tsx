"use client";

import {
  ArrowLeft,
  Boxes,
  Bug,
  Building2,
  CreditCard,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

export interface AdminNavBadges {
  /** Orders waiting for confirmation. */
  orders?: number;
  /** Unresolved error groups. */
  errors?: number;
}

const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  badge?: { key: keyof AdminNavBadges; className: string; title: string };
}[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  {
    href: "/admin/orders",
    label: "Orders",
    icon: Package,
    badge: { key: "orders", className: "bg-amber-100 text-amber-800", title: "Pending orders" },
  },
  { href: "/admin/inventory", label: "Inventory", icon: Boxes },
  { href: "/admin/cards", label: "Cards", icon: CreditCard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/organizations", label: "Organizations", icon: Building2 },
  { href: "/admin/audit", label: "Audit logs", icon: ScrollText },
  { href: "/admin/privacy", label: "Privacy requests", icon: ShieldAlert },
  {
    href: "/admin/errors",
    label: "Errors",
    icon: Bug,
    badge: { key: "errors", className: "bg-red-100 text-red-700", title: "Open errors" },
  },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminNav({ email, badges = {}, children }: { email: string; badges?: AdminNavBadges; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  const links = (mobile: boolean) =>
    NAV.map((n) => {
      const isActive = active(n.href, n.exact);
      const count = n.badge ? (badges[n.badge.key] ?? 0) : 0;
      return (
      <Link
        key={n.href}
        href={n.href}
        className={cn(
          "flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors",
          mobile ? "shrink-0 px-3 py-1.5" : "px-3 py-2",
          isActive ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5",
        )}
      >
        <n.icon className="size-4" />
        {n.label}
        {n.badge && count > 0 && (
          <span
            title={`${n.badge.title}: ${count}`}
            className={cn(
              "ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
              isActive ? "bg-white/20 text-white" : n.badge.className,
            )}
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
      );
    });

  return (
    <div className="flex min-h-dvh flex-1">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="px-5 py-5">
          <Link href="/admin" className="text-lg font-bold tracking-tight">
            NFSEE <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-white">Admin</span>
          </Link>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">{links(false)}</nav>
        <div className="border-t border-border p-3">
          <div className="truncate px-3 text-xs text-muted">{email}</div>
          <Link href="/dashboard" className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-black/5">
            <ArrowLeft className="size-4" /> Back to dashboard
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur lg:hidden">
          <div className="flex h-14 items-center justify-between gap-3 px-4">
            <Link href="/admin" className="text-lg font-bold tracking-tight">
              NFSEE <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-white">Admin</span>
            </Link>
            <Link href="/dashboard" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-black/5">
              <ArrowLeft className="size-4" /> Dashboard
            </Link>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">{links(true)}</nav>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
