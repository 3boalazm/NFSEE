"use client";

import {
  BarChart3,
  Bell,
  Building2,
  CreditCard,
  ExternalLink,
  IdCard,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Shield,
  ShoppingBag,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LocaleSwitch } from "@/components/LocaleSwitch";
import { cn } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api } from "@/lib/api.client";
import type { Me } from "@/lib/types";

interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

function Notifications({ initialUnread }: { initialUnread: number }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(initialUnread);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      const r = await api<{ items: Notification[]; unread: number }>("/notifications");
      setItems(r.items);
      setUnread(r.unread);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} className="relative rounded-lg p-2 hover:bg-black/5" aria-label={t.nav.notifications}>
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -end-0.5 flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm font-semibold">{t.nav.notifications}</span>
            {unread > 0 && (
              <button
                className="text-xs text-muted hover:underline"
                onClick={async () => {
                  await api("/notifications/read-all", { method: "POST" });
                  setUnread(0);
                  setItems((xs) => xs.map((x) => ({ ...x, readAt: new Date().toISOString() })));
                }}
              >
                {t.nav.markAllRead}
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">{t.nav.noNotifications}</p>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  href={n.link ?? "#"}
                  onClick={() => setOpen(false)}
                  className={cn("block border-b border-border px-4 py-3 last:border-0 hover:bg-black/[0.02]", !n.readAt && "bg-indigo-50/50")}
                >
                  <div className="text-sm font-medium">{n.title}</div>
                  {n.body && <div className="text-xs text-muted">{n.body}</div>}
                  <div className="mt-1 text-[11px] text-muted">{formatDate(n.createdAt, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DashboardShell({ me, children }: { me: Me; children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const personal = me.profiles.find((p) => !p.organizationId) ?? me.profiles[0];

  const nav = [
    { href: "/dashboard", label: t.nav.overview, icon: LayoutDashboard, exact: true },
    { href: "/dashboard/profile", label: t.nav.profile, icon: IdCard },
    { href: "/dashboard/cards", label: t.nav.cards, icon: CreditCard },
    { href: "/dashboard/orders", label: t.nav.orders, icon: ShoppingBag },
    { href: "/dashboard/contacts", label: t.nav.contacts, icon: Users },
    { href: "/dashboard/analytics", label: t.nav.analytics, icon: BarChart3 },
    { href: "/dashboard/settings", label: t.nav.settings, icon: Settings },
  ];
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));

  async function signOut() {
    await api("/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const navLinks = (mobile = false) => (
    <>
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={cn(
            "flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors",
            mobile ? "shrink-0 px-3 py-1.5" : "px-3 py-2",
            isActive(n.href, n.exact) ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5",
          )}
        >
          <n.icon className="size-4" />
          {n.label}
        </Link>
      ))}
    </>
  );

  return (
    <div className="flex min-h-dvh flex-1">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-border bg-surface lg:flex">
        <div className="px-5 py-5">
          <Link href="/dashboard" className="text-lg font-bold tracking-tight">NFSEE</Link>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {navLinks()}
          <div className="pt-5">
            <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{t.nav.organization}</div>
            {me.memberships.map((m) => (
              <Link
                key={m.id}
                href={m.role === "ADMIN" ? `/dashboard/org/${m.organization.id}` : `/dashboard/profile?profile=${me.profiles.find((p) => p.organizationId === m.organization.id)?.id ?? ""}`}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium",
                  pathname.startsWith(`/dashboard/org/${m.organization.id}`) ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5",
                )}
              >
                <span className="flex size-5 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: m.organization.brandColor ?? "#111" }}>
                  {m.organization.name.charAt(0)}
                </span>
                <span className="truncate">{m.organization.name}</span>
              </Link>
            ))}
            <Link href="/dashboard/settings#orgs" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted hover:bg-black/5">
              <Plus className="size-4" /> {t.nav.createOrg}
            </Link>
          </div>
          {me.isPlatformAdmin && (
            <div className="pt-5">
              <Link href="/admin" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground/80 hover:bg-black/5">
                <Shield className="size-4" /> {t.nav.admin}
              </Link>
            </div>
          )}
        </nav>
        <div className="border-t border-border p-3">
          <div className="truncate px-3 text-sm font-medium">{me.name ?? me.email}</div>
          <div className="ltr truncate px-3 text-xs text-muted">{me.email}</div>
          <div className="mt-2 flex items-center justify-between">
            <LocaleSwitch persist />
            <button onClick={signOut} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-black/5">
              <LogOut className="size-4 rtl:rotate-180" /> {t.common.signOut}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <Link href="/dashboard" className="text-lg font-bold tracking-tight lg:hidden">NFSEE</Link>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-1">
              {personal && (
                <a
                  href={`/p/${personal.slug}`}
                  target="_blank"
                  className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm hover:bg-black/5 sm:inline-flex"
                >
                  <ExternalLink className="size-4" /> {t.nav.viewProfile}
                </a>
              )}
              {me.memberships.some((m) => m.role === "ADMIN") && (
                <Link href={`/dashboard/org/${me.memberships.find((m) => m.role === "ADMIN")!.organization.id}`} className="rounded-lg p-2 hover:bg-black/5 lg:hidden" aria-label={t.nav.organization}>
                  <Building2 className="size-5" />
                </Link>
              )}
              <Notifications initialUnread={me.unreadNotifications} />
              <div className="lg:hidden">
                <LocaleSwitch persist />
              </div>
              <button onClick={signOut} className="rounded-lg p-2 hover:bg-black/5 lg:hidden" aria-label={t.common.signOut}>
                <LogOut className="size-5 rtl:rotate-180" />
              </button>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
            {navLinks(true)}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
