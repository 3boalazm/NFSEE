"use client";

import { Pencil, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, CARD_STATUS_COLOR, CopyButton, EmptyState, ErrorText, Field, Input, Panel, Select, cn } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { OrgRole } from "@/lib/types";
import type { Invite, Member } from "../_lib/types";

interface InviteResult {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
  inviteUrl: string;
  emailSent: boolean;
}

export function MembersClient({
  orgId,
  initialMembers,
  initialInvites,
}: {
  orgId: string;
  initialMembers: Member[];
  initialInvites: Invite[];
}) {
  const { t, locale } = useI18n();
  const [members, setMembers] = useState(initialMembers);
  const [invites, setInvites] = useState(initialInvites);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("MEMBER");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [lastInvite, setLastInvite] = useState<InviteResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const active = members.filter((m) => m.status !== "REMOVED");
  const removed = members.filter((m) => m.status === "REMOVED");

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    setInviteError("");
    try {
      const r = await api<InviteResult>(`/organizations/${orgId}/invites`, { method: "POST", body: { email: email.trim(), role } });
      setLastInvite(r);
      setEmail("");
      setInvites(await api<Invite[]>(`/organizations/${orgId}/invites`));
    } catch (err) {
      setInviteError(errorMessage(err));
    } finally {
      setInviting(false);
    }
  }

  async function revoke(id: string) {
    setBusy(id);
    setError("");
    try {
      await api(`/organizations/${orgId}/invites/${id}`, { method: "DELETE" });
      setInvites((xs) => xs.filter((x) => x.id !== id));
      if (lastInvite?.id === id) setLastInvite(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function updateMember(m: Member, body: { role?: OrgRole; status?: "REMOVED" | "ACTIVE" }) {
    if (body.status === "REMOVED" && !window.confirm(t.org.removeConfirm)) return;
    setBusy(m.id);
    setError("");
    try {
      setMembers(await api<Member[]>(`/organizations/${orgId}/members/${m.id}`, { method: "PATCH", body }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title={t.org.invite} className="lg:col-span-3">
          <form onSubmit={invite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label={t.org.inviteEmail} className="flex-1">
              <Input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                autoComplete="off"
              />
            </Field>
            <Field label={t.org.role}>
              <Select value={role} onChange={(e) => setRole(e.target.value as OrgRole)} className="w-full sm:w-36">
                <option value="MEMBER">{t.org.roles.MEMBER}</option>
                <option value="ADMIN">{t.org.roles.ADMIN}</option>
              </Select>
            </Field>
            <Button type="submit" loading={inviting} disabled={!email.trim()}>
              <UserPlus className="size-4" /> {t.org.invite}
            </Button>
          </form>
          <div className="mt-2">
            <ErrorText>{inviteError}</ErrorText>
          </div>
          {lastInvite && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-sm font-medium text-emerald-900">{t.org.inviteLink}</div>
              <div className="mt-0.5 text-xs text-emerald-800">
                <span className="ltr">{lastInvite.email}</span> · {t.org.roles[lastInvite.role]} ·{" "}
                {locale === "ar" ? "ينتهي" : "expires"} {formatDate(lastInvite.expiresAt, locale)}
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="ltr min-w-0 flex-1 truncate rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 text-xs">
                  {lastInvite.inviteUrl}
                </code>
                <CopyButton value={lastInvite.inviteUrl} label={t.common.copy} copiedLabel={t.common.copied} />
              </div>
              <p className="mt-2 text-xs text-emerald-800">
                {lastInvite.emailSent
                  ? locale === "ar"
                    ? "تم إرسال الدعوة بالبريد. يمكنك أيضًا مشاركة الرابط مباشرة."
                    : "Invite emailed. You can also share the link directly."
                  : locale === "ar"
                    ? "لم يتم إرسال بريد — انسخ الرابط وأرسله للعضو بنفسك."
                    : "No email was sent — copy the link and send it to the member yourself."}
              </p>
            </div>
          )}
        </Panel>

        <Panel title={t.org.pendingInvites} className="lg:col-span-2">
          {invites.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted">{t.common.none}</p>
          ) : (
            <ul className="-my-2 divide-y divide-border">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="ltr truncate text-sm font-medium">{i.email}</div>
                    <div className="text-xs text-muted">
                      {t.org.roles[i.role]} · {locale === "ar" ? "ينتهي" : "expires"} {formatDate(i.expiresAt, locale)}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" loading={busy === i.id} onClick={() => revoke(i.id)}>
                    {t.org.revoke}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <ErrorText>{error}</ErrorText>

      <Panel title={`${t.org.members} · ${active.length}`} className="overflow-hidden">
        {members.length === 0 ? (
          <EmptyState title={t.common.noResults} />
        ) : (
          <ul className="-mx-5 -my-5 divide-y divide-border">
            {[...active, ...removed].map((m) => (
              <MemberRow
                key={m.id}
                m={m}
                busy={busy === m.id}
                onRole={(r) => updateMember(m, { role: r })}
                onRemove={() => updateMember(m, { status: "REMOVED" })}
              />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function MemberRow({
  m,
  busy,
  onRole,
  onRemove,
}: {
  m: Member;
  busy: boolean;
  onRole: (r: OrgRole) => void;
  onRemove: () => void;
}) {
  const { t, locale } = useI18n();
  const isRemoved = m.status === "REMOVED";
  const profile = m.user.profiles[0];
  const name = m.user.name ?? m.user.email;

  return (
    <li className={cn("flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center", isRemoved && "bg-black/[0.02] opacity-60")}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {profile?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.avatarUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-sm font-semibold">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-medium">{name}</span>
            {isRemoved ? (
              <Badge color="gray">{t.org.removed}</Badge>
            ) : (
              <Badge color={m.role === "ADMIN" ? "violet" : "gray"}>{t.org.roles[m.role]}</Badge>
            )}
          </div>
          <div className="ltr truncate text-xs text-muted">{m.user.email}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {profile ? (
              <span>
                {profile.jobTitle ? `${profile.jobTitle} · ` : ""}
                {profile.status === "PUBLISHED" ? t.editor.published : t.editor.draft}
              </span>
            ) : (
              <span>{locale === "ar" ? "لا يوجد بروفايل للشركة" : "No organization profile"}</span>
            )}
            {m.user.ownedCards.map((c) => (
              <Badge key={c.id} color={CARD_STATUS_COLOR[c.status] ?? "gray"}>
                <span className="ltr">{c.serial}</span>
              </Badge>
            ))}
            {m.user.lastLoginAt && (
              <span>
                {locale === "ar" ? "آخر دخول" : "Last sign-in"} {formatDate(m.user.lastLoginAt, locale)}
              </span>
            )}
          </div>
        </div>
      </div>

      {!isRemoved && (
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {profile && (
            <Link
              href={`/dashboard/profile?profile=${profile.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]"
            >
              <Pencil className="size-3.5" /> {locale === "ar" ? "تعديل البروفايل" : "Edit profile"}
            </Link>
          )}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onRole(m.role === "ADMIN" ? "MEMBER" : "ADMIN")}>
            {m.role === "ADMIN" ? t.org.makeMember : t.org.makeAdmin}
          </Button>
          <Button variant="ghost" size="sm" loading={busy} onClick={onRemove} className="text-red-600" aria-label={t.org.removeMember} title={t.org.removeMember}>
            <UserMinus className="size-4" />
            <span className="sm:hidden">{t.org.removeMember}</span>
          </Button>
        </div>
      )}
    </li>
  );
}
