import { redirect } from "next/navigation";
import { authedApi } from "@/lib/api.server";
import type { Me } from "@/lib/types";
import { Onboarding } from "./Onboarding";

export const metadata = { title: "Get started" };

export default async function OnboardingPage(props: PageProps<"/onboarding">) {
  const me = await authedApi<Me>("/me");
  const sp = await props.searchParams;
  const hasPersonal = me.profiles.some((p) => !p.organizationId);
  if (hasPersonal && sp.step !== "card") redirect("/dashboard");
  return <Onboarding initialStep={hasPersonal ? "card" : "profile"} email={me.email} name={me.name} />;
}
