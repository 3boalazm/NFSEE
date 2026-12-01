import { getI18n } from "@/i18n/server";
import { PrivacyRequestForm } from "./PrivacyRequestForm";

export const metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const { locale } = await getI18n();
  const ar = locale === "ar";
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-12">
      <h1 className="text-2xl font-semibold">{ar ? "الخصوصية" : "Privacy"}</h1>
      <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-foreground/85">
        {ar ? (
          <>
            <p>عند فتح بروفايل لا نجمع بياناتك الشخصية تلقائيًا. نسجّل فقط أحداثًا مجهولة (مثل فتح الصفحة) باستخدام معرّف عشوائي للمتصفح يتم تشفيره ويتغير يوميًا.</p>
            <p>إذا اخترت مشاركة بياناتك مع صاحب البروفايل، نسجل البيانات التي أرسلتها ونص الموافقة ووقتها. هذه الموافقة لمشاركة بيانات التواصل فقط، وليست موافقة على الرسائل التسويقية.</p>
            <p>يمكنك طلب حذف بياناتك أو تصحيحها من خلال النموذج أدناه.</p>
          </>
        ) : (
          <>
            <p>Opening a profile never collects your personal data automatically. We only record anonymous events (like a page open) using a random browser id that is hashed and rotates daily.</p>
            <p>If you choose to share your details with a profile owner, we store what you submitted plus the exact consent text and time. That consent covers sharing contact details only — it is not consent to marketing.</p>
            <p>You can ask for your data to be deleted or corrected using the form below.</p>
          </>
        )}
      </div>
      <PrivacyRequestForm ar={ar} />
    </main>
  );
}
