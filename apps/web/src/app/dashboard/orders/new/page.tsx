import { authedApi } from "@/lib/api.server";
import type { Me, OrderCatalog } from "@/lib/types";
import { NewOrderForm } from "./NewOrderForm";

export const metadata = { title: "Order cards" };

export default async function NewOrderPage() {
  const [catalog, me] = await Promise.all([authedApi<OrderCatalog>("/orders/catalog"), authedApi<Me>("/me")]);
  const adminOrgs = me.memberships
    .filter((m) => m.role === "ADMIN")
    .map((m) => ({ id: m.organization.id, name: m.organization.name }));
  return <NewOrderForm catalog={catalog} adminOrgs={adminOrgs} defaultName={me.name ?? ""} />;
}
