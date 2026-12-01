import { getI18n } from "@/i18n/server";
import { VerifyRequest } from "./VerifyRequest";

export const metadata = { title: "Confirm privacy request", robots: { index: false } };

export default async function PrivacyVerifyPage(props: PageProps<"/privacy/verify">) {
  const { t } = await getI18n();
  const sp = await props.searchParams;
  const token = typeof sp.token === "string" ? sp.token.trim() : "";
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-5 py-12">
      <h1 className="text-2xl font-semibold">{t.privacy.verifyTitle}</h1>
      <VerifyRequest token={token} />
    </main>
  );
}
