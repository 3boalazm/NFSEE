import { authedApi } from "@/lib/api.server";
import { getAdminOrg } from "../_lib/server";
import type { Invite, Member } from "../_lib/types";
import { MembersClient } from "./MembersClient";

export default async function OrgMembersPage(props: PageProps<"/dashboard/org/[orgId]/members">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  const [members, invites] = await Promise.all([
    authedApi<Member[]>(`/organizations/${org.id}/members`),
    authedApi<Invite[]>(`/organizations/${org.id}/invites`),
  ]);
  return <MembersClient orgId={org.id} initialMembers={members} initialInvites={invites} />;
}
