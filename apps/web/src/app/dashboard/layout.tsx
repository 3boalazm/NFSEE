import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { authedApi } from "@/lib/api.server";
import type { Me } from "@/lib/types";

export const metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const me = await authedApi<Me>("/me");
  if (me.profiles.length === 0) redirect("/onboarding");
  return <DashboardShell me={me}>{children}</DashboardShell>;
}
