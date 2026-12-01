"use client";

import { ArrowRight, CalendarClock, CirclePlus, Handshake, PencilLine, RefreshCw, StickyNote, Tags } from "lucide-react";
import { useState } from "react";
import { Button, ErrorText, Panel, Textarea, cn } from "@/components/ui";
import { formatDate, useI18n } from "@/i18n/client";
import { api, errorMessage } from "@/lib/api.client";
import type { Activity, ContactDetail, ContactStatus } from "@/lib/types";

const ICONS: Record<Activity["type"], React.ComponentType<{ className?: string }>> = {
  CREATED: CirclePlus,
  EXCHANGE: Handshake,
  NOTE: StickyNote,
  STATUS_CHANGED: RefreshCw,
  TAGS_CHANGED: Tags,
  FOLLOW_UP_SET: CalendarClock,
  UPDATED: PencilLine,
};

export function ActivityTimeline({ contact, onNoteAdded }: { contact: ContactDetail; onNoteAdded: () => Promise<void> }) {
  const { t } = useI18n();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/contacts/${contact.id}/activities`, { method: "POST", body: { body: body.trim() } });
      setBody("");
      await onNoteAdded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t.contacts.notes}>
      <form onSubmit={submit} className="space-y-2">
        <Textarea
          rows={3}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t.contacts.addNote}
          aria-label={t.contacts.addNote}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
          }}
        />
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={busy} disabled={!body.trim()}>
            {t.contacts.saveNote}
          </Button>
        </div>
      </form>

      {contact.activities.length === 0 ? (
        <p className="mt-6 text-center text-sm text-muted">{t.common.noResults}</p>
      ) : (
        <ol className="mt-6 space-y-5">
          {contact.activities.map((a) => (
            <TimelineItem key={a.id} activity={a} />
          ))}
        </ol>
      )}
    </Panel>
  );
}

function TimelineItem({ activity: a }: { activity: Activity }) {
  const { t, locale } = useI18n();
  const Icon = ICONS[a.type] ?? PencilLine;
  const isNote = a.type === "NOTE";
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          isNote ? "bg-amber-50 text-amber-700" : "bg-background text-muted ring-1 ring-inset ring-border",
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
          <span className="font-medium">{t.contacts.activity[a.type] ?? a.type}</span>
          <span className="text-xs text-muted">
            {a.actor ? (a.actor.name ?? a.actor.email) : null}
            {a.actor ? " · " : null}
            <time dateTime={a.createdAt}>
              {formatDate(a.createdAt, locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </time>
          </span>
        </div>
        <ActivityBody activity={a} />
      </div>
    </li>
  );
}

function ActivityBody({ activity: a }: { activity: Activity }) {
  const { t, locale } = useI18n();
  const meta = (a.meta ?? {}) as Record<string, unknown>;
  const statusLabel = (s: unknown) => t.contacts.statusLabels[s as ContactStatus] ?? String(s ?? "—");
  const date = (v: unknown) => (typeof v === "string" ? formatDate(v, locale) : t.contacts.noFollowUp);

  switch (a.type) {
    case "NOTE":
      return <p className="mt-1.5 whitespace-pre-wrap break-words rounded-lg bg-background px-3 py-2 text-sm">{a.body}</p>;
    case "STATUS_CHANGED":
      return (
        <FromTo>
          <span>{statusLabel(meta.from)}</span>
          <ArrowRight className="size-3.5 rtl:rotate-180" />
          <span className="font-medium text-foreground">{statusLabel(meta.to)}</span>
        </FromTo>
      );
    case "FOLLOW_UP_SET":
      return (
        <FromTo>
          <span>{date(meta.from)}</span>
          <ArrowRight className="size-3.5 rtl:rotate-180" />
          <span className="font-medium text-foreground">{date(meta.to)}</span>
        </FromTo>
      );
    case "TAGS_CHANGED": {
      const from = Array.isArray(meta.from) ? (meta.from as string[]) : [];
      const to = Array.isArray(meta.to) ? (meta.to as string[]) : [];
      const added = to.filter((x) => !from.includes(x));
      const removed = from.filter((x) => !to.includes(x));
      return (
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
          {added.map((x) => (
            <span key={`+${x}`} className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700"><bdi>+#{x}</bdi></span>
          ))}
          {removed.map((x) => (
            <span key={`-${x}`} className="rounded-md bg-red-50 px-1.5 py-0.5 text-red-700 line-through"><bdi>#{x}</bdi></span>
          ))}
        </div>
      );
    }
    case "UPDATED": {
      const fields = Array.isArray(meta.fields) ? (meta.fields as string[]) : [];
      const names: Record<string, string> = {
        fullName: t.contacts.name,
        company: t.contacts.company,
        position: t.contacts.position,
        email: t.contacts.email,
        emailNormalized: "",
        phone: t.contacts.phone,
        phoneNormalized: "",
        website: t.contacts.website,
      };
      const shown = fields.map((f) => names[f] ?? f).filter(Boolean);
      return shown.length ? <p className="mt-0.5 text-xs text-muted">{shown.join(locale === "ar" ? "، " : ", ")}</p> : null;
    }
    case "EXCHANGE": {
      const src = typeof meta.source === "string" ? meta.source : null;
      return (
        <p className="mt-0.5 text-xs text-muted">
          {src && <>{locale === "ar" ? "عبر" : "via"} <span className="ltr">{src}</span></>}
          {locale !== "ar" && a.body ? <>{src ? " · " : ""}{a.body}</> : null}
        </p>
      );
    }
    default:
      return locale !== "ar" && a.body ? <p className="mt-0.5 text-xs text-muted">{a.body}</p> : null;
  }
}

function FromTo({ children }: { children: React.ReactNode }) {
  return <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">{children}</div>;
}
