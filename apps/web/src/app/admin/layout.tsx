import { notFound } from "next/navigation";
import { authedApi, serverApi } from "@/lib/api.server";
import type { Me } from "@/lib/types";
import { AdminNav, type AdminNavBadges } from "./_components/AdminNav";
import type { AdminOrderList } from "./_components/shared";

export const metadata = { title: { default: "Admin", template: "%s · NFSEE Admin" }, robots: { index: false, follow: false } };

/** Nav badge counts. Best effort: a failing endpoint must never take the whole console down. */
async function navBadges(): Promise<AdminNavBadges> {
  const [orders, errors] = await Promise.all([
    serverApi<AdminOrderList>("/admin/orders?pageSize=1").catch(() => null),
    serverApi<{ open: number }>("/admin/errors?state=open").catch(() => null),
  ]);
  return { orders: orders?.counts.PENDING ?? 0, errors: errors?.open ?? 0 };
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const me = await authedApi<Me>("/me");
  // Hide the console's existence from everyone else.
  if (!me.isPlatformAdmin) notFound();
  const badges = await navBadges();
  return (
    // English-only console: force LTR + Latin font even when the site locale is Arabic.
    <div dir="ltr" lang="en" className="flex flex-1 flex-col text-left font-sans">
      <AdminNav email={me.email} badges={badges}>
        {children}
      </AdminNav>
    </div>
  );
}
