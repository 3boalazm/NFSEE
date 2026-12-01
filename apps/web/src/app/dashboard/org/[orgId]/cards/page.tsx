import { authedApi } from "@/lib/api.server";
import type { Card } from "@/lib/types";
import { getAdminOrg } from "../_lib/server";
import type { OrgProfile } from "../_lib/types";
import { CardsClient } from "./CardsClient";

export default async function OrgCardsPage(props: PageProps<"/dashboard/org/[orgId]/cards">) {
  const { orgId } = await props.params;
  const org = await getAdminOrg(orgId);
  if (!org) return null;
  const [cards, profiles] = await Promise.all([
    authedApi<Card[]>(`/organizations/${org.id}/cards`),
    authedApi<OrgProfile[]>(`/organizations/${org.id}/profiles`),
  ]);
  return <CardsClient orgId={org.id} initialCards={cards} profiles={profiles} />;
}
