import { PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import { OrderSettingsForm, type OrderSettings } from "./OrderSettingsForm";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const settings = await authedApi<OrderSettings>("/admin/settings/orders");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Card prices, shipping and payment methods shown to customers. Changes apply to new orders right away; existing orders keep the prices they were placed at."
      />
      <OrderSettingsForm initial={settings} />
    </div>
  );
}
