import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { OrgTabs } from "./_components/OrgTabs";
import { getOrg } from "./_lib/server";

export default async function OrgLayout(props: LayoutProps<"/dashboard/org/[orgId]">) {
  const { orgId } = await props.params;
  const { locale, t } = await getI18n();
  const org = await getOrg(orgId);

  if (!org || org.myRole !== "ADMIN") {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-border bg-surface px-6 py-12 text-center">
        <ShieldAlert className="mx-auto mb-3 size-8 text-muted" />
        <h1 className="text-lg font-semibold">{locale === "ar" ? "للمسؤولين فقط" : "Admins only"}</h1>
        <p className="mt-2 text-sm text-muted">
          {org
            ? locale === "ar"
              ? `لوحة ${org.name} متاحة لمسؤولي الشركة فقط. يمكنك تعديل بروفايلك في الشركة من صفحة هويتي.`
              : `The ${org.name} dashboard is only available to organization admins. You can still edit your organization profile from My Identity.`
            : locale === "ar"
              ? "هذه الشركة غير موجودة أو لست عضوًا فيها."
              : "This organization doesn't exist or you're not a member of it."}
        </p>
        <Link href={org ? "/dashboard/profile" : "/dashboard"} className="mt-5 inline-block text-sm font-semibold underline">
          {org ? t.nav.profile : t.nav.overview}
        </Link>
      </div>
    );
  }

  const brand = org.brandColor ?? "#111114";
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          {org.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={org.logoUrl} alt="" className="size-12 shrink-0 rounded-xl border border-border bg-surface object-contain" />
          ) : (
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white"
              style={{ background: brand }}
              aria-hidden
            >
              {org.name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium uppercase tracking-wider text-muted">{t.nav.organization}</div>
            <h1 className="truncate text-2xl font-semibold tracking-tight">{org.name}</h1>
          </div>
        </div>
        <OrgTabs orgId={org.id} />
      </div>
      {props.children}
    </div>
  );
}
