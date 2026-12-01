import { authedApi } from "@/lib/api.server";
import type { Profile } from "@/lib/types";
import { ProfileEditor } from "./ProfileEditor";

export const metadata = { title: "My Identity" };

export default async function ProfilePage(props: PageProps<"/dashboard/profile">) {
  const sp = await props.searchParams;
  const mine = await authedApi<Profile[]>("/profiles");
  const requested = typeof sp.profile === "string" && sp.profile ? sp.profile : null;
  const orgParam = typeof sp.org === "string" ? sp.org : null;
  const id =
    requested ??
    mine.find((p) => (orgParam ? p.organizationId === orgParam : !p.organizationId))?.id ??
    mine[0]?.id;
  // org admins may open a member's profile by id even though it isn't in their own list
  const profile = await authedApi<Profile>(`/profiles/${id}`);
  return (
    <ProfileEditor
      key={profile.id}
      initial={profile}
      myProfiles={mine.map((p) => ({ id: p.id, displayName: p.displayName, organization: p.organization?.name ?? null }))}
      welcome={sp.welcome === "1"}
    />
  );
}
