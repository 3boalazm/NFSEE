import { authedApi } from "@/lib/api.server";
import type { Order } from "@/lib/types";
import { OrdersList } from "./OrdersList";

export const metadata = { title: "Card orders" };

export default async function OrdersPage() {
  const orders = await authedApi<Order[]>("/orders");
  return <OrdersList orders={orders} />;
}
