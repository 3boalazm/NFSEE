import { notFound } from "next/navigation";
import { ApiError, authedApi } from "@/lib/api.server";
import type { Order } from "@/lib/types";
import { OrderDetail } from "./OrderDetail";

export const metadata = { title: "Order" };

export default async function OrderPage(props: PageProps<"/dashboard/orders/[id]">) {
  const { id } = await props.params;
  let order: Order;
  try {
    order = await authedApi<Order>(`/orders/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403 || e.status === 400)) notFound();
    throw e;
  }
  return <OrderDetail initial={order} />;
}
