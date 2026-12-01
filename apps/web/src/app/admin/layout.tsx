import { notFound } from "next/navigation";
import { authedApi } from "@/lib/api.server";
import type { Me } from "@/lib/types";
import { AdminNav } from "./_components/AdminNav";

export const metadata = { title: { default: "Admin", template: "%s · NFSEE Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const me = await authedApi<Me>("/me");
  // Hide the console's existence from everyone else.
  if (!me.isPlatformAdmin) notFound();
  return (
    // English-only console: force LTR + Latin font even when the site locale is Arabic.
    <div dir="ltr" lang="en" className="flex flex-1 flex-col text-left font-sans">
      <AdminNav email={me.email}>{children}</AdminNav>
    </div>
  );
}
