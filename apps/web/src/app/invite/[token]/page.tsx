import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { ApiError, serverApi } from "@/lib/api.server";
import type { Me } from "@/lib/types";
import { AcceptInvite } from "./AcceptInvite";

interface InvitePreview {
  organization: { name: string; logoUrl: string | null; brandColor: string | null };
  email: string;
  role: string;
}

export const metadata = { title: "Invitation" };

export default async function InvitePage(props: PageProps<"/invite/[token]">) {
  const { token } = await props.params;
  const { t } = await getI18n();
  let invite: InvitePreview | null = null;
  let error: string | null = null;
  try {
    invite = await serverApi<InvitePreview>(`/invites/${encodeURIComponent(token)}`);
  } catch (e) {
    error = e instanceof ApiError ? e.message : t.common.error;
  }
  const me = await serverApi<Me>("/me").catch(() => null);

  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-7 text-center shadow-sm">
        {invite ? (
          <>
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl text-xl font-bold text-white" style={{ background: invite.organization.brandColor ?? "#111" }}>
              {invite.organization.name.charAt(0)}
            </div>
            <p className="text-sm text-muted">{t.org.acceptTitle}</p>
            <h1 className="mt-1 text-xl font-semibold">{invite.organization.name}</h1>
            <p className="ltr mt-2 text-sm text-muted">{invite.email}</p>
            <div className="mt-6">
              {me ? (
                me.email.toLowerCase() === invite.email ? (
                  <AcceptInvite token={token} />
                ) : (
                  <p className="text-sm text-red-600">{t.org.wrongAccount}</p>
                )
              ) : (
                <Link href={`/login?next=/invite/${token}`} className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-foreground text-sm font-medium text-white">
                  {t.org.signInToAccept}
                </Link>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">{error}</p>
        )}
      </div>
    </main>
  );
}
