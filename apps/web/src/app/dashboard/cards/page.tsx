import { authedApi } from "@/lib/api.server";
import type { Card, Profile } from "@/lib/types";
import { CardsClient, type ProfileOption } from "./CardsClient";

export const metadata = { title: "My Cards" };

export default async function CardsPage() {
  const [cards, profiles] = await Promise.all([authedApi<Card[]>("/cards"), authedApi<Profile[]>("/profiles")]);
  const options: ProfileOption[] = profiles.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    slug: p.slug,
    organizationId: p.organizationId,
    organizationName: p.organization?.name ?? null,
  }));
  return <CardsClient initialCards={cards} profiles={options} />;
}
