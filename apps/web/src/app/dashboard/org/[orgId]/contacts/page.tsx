import { Info } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { authedApi } from "@/lib/api.server";
import type { Contact, ContactStatus, Paged } from "@/lib/types";
import { getAdminOrg } from "../_lib/server";
import type { Member } from "../_lib/types";
import { ContactsClient } from "./ContactsClient";

const STATUSES: ContactStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "FOLLOW_UP", "ARCHIVED"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function OrgContactsPage(props: PageProps<"/dashboard/org/[orgId]/contacts">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  const { locale } = await getI18n();
  const sp = await props.searchParams;

  const q = one(sp.q).slice(0, 100);
  const statusRaw = one(sp.status);
  const status = (STATUSES as string[]).includes(statusRaw) ? (statusRaw as ContactStatus) : "";
  const owner = one(sp.owner);
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const qs = new URLSearchParams({ scope: "org", organizationId: org.id, page: String(page) });
  if (q) qs.set("q", q);
  if (status) qs.set("status", status);
  if (owner) qs.set("ownerUserId", owner);

  const [data, members] = await Promise.all([
    authedApi<Paged<Contact>>(`/contacts?${qs.toString()}`),
    authedApi<Member[]>(`/organizations/${org.id}/members`),
  ]);

  return (
    <div className="space-y-4">
      {org.contactOwnership === "PERSONAL" && (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {locale === "ar"
              ? "تستخدم شركتك الملكية الشخصية لجهات الاتصال: ما يجمعه كل عضو يبقى خاصًا به ولا يظهر هنا. هذه القائمة تعرض فقط جهات الاتصال المملوكة للشركة. يمكنك تغيير ذلك من «الهوية والإعدادات»."
              : "Your organization uses personal contact ownership: contacts a member collects stay private to them and don't appear here. This list only shows organization-owned contacts. You can change this in Branding & settings."}
          </span>
        </p>
      )}
      <ContactsClient
        orgId={org.id}
        data={data}
        filters={{ q, status, owner }}
        members={members.map((m) => ({ userId: m.userId, name: m.user.name ?? m.user.email, removed: m.status === "REMOVED" }))}
      />
    </div>
  );
}
