import { getAdminOrg } from "../_lib/server";
import { SettingsForm } from "./SettingsForm";

export default async function OrgSettingsPage(props: PageProps<"/dashboard/org/[orgId]/settings">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  return <SettingsForm org={org} />;
}
