"use client";

import { ShieldCheck } from "lucide-react";
import { Badge, Panel } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import type { ContactDetail } from "@/lib/types";

const DATETIME: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" };

export function ExchangeRecords({ exchanges }: { exchanges: ContactDetail["exchanges"] }) {
  const { t, locale } = useI18n();
  const ar = locale === "ar";

  const sourceLabel = (s: string) =>
    ({
      NFC: t.contacts.sourceLabels.NFC_EXCHANGE,
      QR: t.contacts.sourceLabels.QR_EXCHANGE,
      LINK: t.contacts.sourceLabels.LINK_EXCHANGE,
      DIRECT: t.contacts.sourceLabels.LINK_EXCHANGE,
    })[s] ?? s;

  const payloadLabels: Record<string, string> = {
    fullName: t.contacts.name,
    email: t.contacts.email,
    phone: t.contacts.phone,
    company: t.contacts.company,
    position: t.contacts.position,
    website: t.contacts.website,
  };

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="size-4" /> {t.contacts.exchangeRecord}
        </span>
      }
    >
      {exchanges.length === 0 ? (
        <p className="text-sm text-muted">
          {ar
            ? "تمت إضافة جهة الاتصال يدويًا — لا يوجد سجل تبادل أو موافقة."
            : "Added manually — there is no exchange or consent record."}
        </p>
      ) : (
        <ol className="space-y-4">
          {exchanges.map((x) => {
            const payload = Object.entries(x.payload ?? {}).filter(([, v]) => v);
            return (
              <li key={x.id} className="space-y-3 rounded-lg border border-border p-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <time dateTime={x.createdAt} className="font-medium">{formatDate(x.createdAt, locale, DATETIME)}</time>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge color="blue">{sourceLabel(x.source)}</Badge>
                    {x.merged && <Badge color="amber">{ar ? "دُمج مع جهة موجودة" : "Merged into existing"}</Badge>}
                  </div>
                </div>

                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted">{t.cards.serial}</dt>
                  <dd className="ltr font-mono">{x.card?.serial ?? "—"}</dd>
                  {payload.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted">{payloadLabels[k] ?? k}</dt>
                      <dd className={["email", "phone", "website"].includes(k) ? "ltr break-all" : "break-words"}>{String(v)}</dd>
                    </div>
                  ))}
                </dl>

                {x.consent ? (
                  <div className="space-y-2 rounded-md bg-background p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="size-3.5" /> {t.contacts.consentGiven}
                    </div>
                    <blockquote className="whitespace-pre-wrap break-words border-s-2 border-border ps-3 text-xs leading-relaxed">
                      {x.consent.text}
                    </blockquote>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted">{t.contacts.policy}</dt>
                      <dd className="ltr font-mono">{x.consent.policyVersion}</dd>
                      <dt className="text-muted">{ar ? "الغرض" : "Purpose"}</dt>
                      <dd className="ltr font-mono break-all">{x.consent.purpose}</dd>
                      <dt className="text-muted">{ar ? "وقت الموافقة" : "Granted"}</dt>
                      <dd>
                        <time dateTime={x.consent.grantedAt}>{formatDate(x.consent.grantedAt, locale, DATETIME)}</time>
                      </dd>
                      {x.consent.withdrawnAt && (
                        <>
                          <dt className="text-red-600">{ar ? "تم سحب الموافقة" : "Withdrawn"}</dt>
                          <dd className="text-red-600">{formatDate(x.consent.withdrawnAt, locale, DATETIME)}</dd>
                        </>
                      )}
                    </dl>
                  </div>
                ) : (
                  <p className="text-xs text-red-600">{ar ? "لا يوجد سجل موافقة لهذا التبادل." : "No consent record for this exchange."}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
