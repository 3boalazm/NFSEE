import { authedApi } from "@/lib/api.server";
import type { Me, OrgRole } from "@/lib/types";
import { SettingsClient, type OrgMembership } from "./SettingsClient";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [me, memberships] = await Promise.all([
    authedApi<Me>("/me"),
    authedApi<{ id: string; role: OrgRole; organization: OrgMembership["organization"] }[]>("/organizations"),
  ]);
  return (
    <SettingsClient
      me={{ name: me.name, email: me.email, locale: me.locale }}
      emailPrefs={{ emailNewContacts: me.emailNewContacts, emailFollowUps: me.emailFollowUps }}
      memberships={memberships.map((m) => ({
        id: m.id,
        role: m.role,
        organization: {
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
          logoUrl: m.organization.logoUrl,
          brandColor: m.organization.brandColor,
        },
      }))}
    />
  );
}
