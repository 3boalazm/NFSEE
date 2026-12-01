"use client";

import { Building2, Download, MapPin, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { dictionaries } from "@/i18n/dictionaries";
import type { PublicLink, PublicProfile } from "@/lib/types";
import { ExchangeSheet } from "./ExchangeSheet";
import { LINK_LABELS, LinkIcon } from "./LinkIcon";
import { resolveTheme } from "./theme";

type Mode = "public" | "preview";

function ensureVisitorId() {
  if (typeof document === "undefined") return;
  if (!/(?:^|; )nfsee_vid=/.test(document.cookie)) {
    const id = crypto.randomUUID().replace(/-/g, "");
    document.cookie = `nfsee_vid=${id}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
  }
}

function track(type: string, slug: string, source: string, meta?: Record<string, string>) {
  const body = JSON.stringify({ type, slug, source, meta });
  // keepalive so CTA clicks that navigate away still get recorded
  fetch("/api/public/events", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
}

export function ProfileView({ profile, mode = "public", source = "direct" }: { profile: PublicProfile; mode?: Mode; source?: string }) {
  const t = dictionaries[profile.locale];
  const dir = profile.locale === "ar" ? "rtl" : "ltr";
  const th = resolveTheme(profile.theme, profile.organization?.brandColor, profile.locale);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const isPublic = mode === "public";

  useEffect(() => {
    if (!isPublic) return;
    ensureVisitorId();
    track("PROFILE_VIEW", profile.slug, source);
    // Drop ?s= from the address bar so a re-shared link isn't counted as an NFC/QR open.
    const url = new URL(window.location.href);
    if (url.searchParams.has("s")) {
      url.searchParams.delete("s");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, [isPublic, profile.slug, source]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  };

  const onCta = (l: PublicLink) => {
    if (isPublic) track("CTA_CLICK", profile.slug, source, { cta: l.kind, linkId: l.id });
  };

  const onShare = async () => {
    if (!isPublic) return;
    track("PROFILE_SHARE", profile.slug, source);
    const url = `${window.location.origin}/p/${profile.slug}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: profile.displayName, url });
        return;
      } catch {
        /* user cancelled */
      }
    }
    await navigator.clipboard.writeText(url);
    flash(t.publicProfile.linkCopied);
  };

  const ctas = profile.links.filter((l) => l.isCta);
  const others = profile.links.filter((l) => !l.isCta);
  const vcfHref = `/api/public/profiles/${profile.slug}/vcf?s=${encodeURIComponent(source)}`;
  const label = (l: PublicLink) => l.label || LINK_LABELS[l.kind][profile.locale];
  const subtitle = [profile.jobTitle, profile.company].filter(Boolean).join(" · ");
  const linkProps = (l: PublicLink) =>
    isPublic
      ? { href: l.url, target: /^https?:/.test(l.url) ? "_blank" : undefined, rel: "noopener noreferrer", onClick: () => onCta(l) }
      : { href: undefined, onClick: (e: React.MouseEvent) => e.preventDefault() };

  const sections: Record<string, React.ReactNode> = {
    actions: (
      <div key="actions" className="space-y-3">
        {ctas.length > 0 && (
          <div className={`grid gap-2 ${ctas.length === 1 ? "grid-cols-1" : ctas.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
            {ctas.map((l) => (
              <a
                key={l.id}
                {...linkProps(l)}
                className="flex flex-col items-center justify-center gap-1.5 px-2 py-3 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{ background: th.card, color: th.fg, borderRadius: th.radius, border: `1px solid ${th.border}` }}
              >
                <span style={{ color: th.primary }}>
                  <LinkIcon kind={l.kind} />
                </span>
                <span className="truncate max-w-full">{label(l)}</span>
              </a>
            ))}
          </div>
        )}
        <a
          href={isPublic ? vcfHref : undefined}
          className="flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
          style={{ background: th.primary, color: th.primaryFg, borderRadius: th.radius }}
        >
          <Download className="size-4" /> {t.publicProfile.saveContact}
        </a>
        {profile.exchangeEnabled && (
          <button
            type="button"
            onClick={() => {
              if (!isPublic) return;
              track("EXCHANGE_STARTED", profile.slug, source);
              setExchangeOpen(true);
            }}
            className="flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold transition-opacity hover:opacity-90"
            style={{ background: "transparent", color: th.fg, borderRadius: th.radius, border: `1.5px solid ${th.fg}22` }}
          >
            <UserPlus className="size-4" /> {t.publicProfile.exchange}
          </button>
        )}
      </div>
    ),
    about: profile.bio ? (
      <section key="about">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: th.muted }}>
          {t.publicProfile.about}
        </h2>
        <p className="whitespace-pre-line text-[15px] leading-relaxed">{profile.bio}</p>
      </section>
    ) : null,
    contact:
      profile.phone || profile.email || profile.website ? (
        <section key="contact">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: th.muted }}>
            {t.publicProfile.contact}
          </h2>
          <div className="divide-y overflow-hidden" style={{ background: th.card, borderRadius: th.radius, borderColor: th.border }}>
            {[
              profile.phone && { kind: "CALL" as const, value: profile.phone, href: `tel:${profile.phone.replace(/[^\d+]/g, "")}` },
              profile.email && { kind: "EMAIL" as const, value: profile.email, href: `mailto:${profile.email}` },
              profile.website && { kind: "WEBSITE" as const, value: profile.website.replace(/^https?:\/\//, "").replace(/\/$/, ""), href: profile.website },
            ]
              .filter((x): x is { kind: "CALL" | "EMAIL" | "WEBSITE"; value: string; href: string } => !!x)
              .map((row) => (
                <a
                  key={row.kind}
                  {...linkProps({ id: row.kind, kind: row.kind, label: null, url: row.href, isCta: false })}
                  className="flex items-center gap-3 px-4 py-3 cursor-pointer"
                  style={{ borderColor: th.border }}
                >
                  <span style={{ color: th.primary }}>
                    <LinkIcon kind={row.kind} className="size-[18px]" />
                  </span>
                  <span className="ltr truncate text-[15px]">{row.value}</span>
                </a>
              ))}
          </div>
        </section>
      ) : null,
    links: others.length ? (
      <section key="links">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: th.muted }}>
          {t.publicProfile.links}
        </h2>
        <div className="space-y-2">
          {others.map((l) => (
            <a
              key={l.id}
              {...linkProps(l)}
              className="flex items-center gap-3 px-4 py-3 transition-opacity hover:opacity-90 cursor-pointer"
              style={{ background: th.card, borderRadius: th.radius, border: `1px solid ${th.border}` }}
            >
              <LinkIcon kind={l.kind} className="size-[18px]" />
              <span className="flex-1 truncate text-[15px] font-medium">{label(l)}</span>
            </a>
          ))}
        </div>
      </section>
    ) : null,
    location: profile.address ? (
      <section key="location">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: th.muted }}>
          {t.publicProfile.location}
        </h2>
        <a
          href={isPublic ? profile.mapUrl ?? `https://maps.google.com/?q=${encodeURIComponent(profile.address)}` : undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-start gap-3 px-4 py-3 cursor-pointer"
          style={{ background: th.card, borderRadius: th.radius, border: `1px solid ${th.border}` }}
        >
          <MapPin className="mt-0.5 size-[18px] shrink-0" style={{ color: th.primary }} />
          <span className="text-[15px]">
            {profile.address}
            <span className="mt-0.5 block text-xs" style={{ color: th.muted }}>
              {t.publicProfile.openMap}
            </span>
          </span>
        </a>
      </section>
    ) : null,
  };

  return (
    <div dir={dir} lang={profile.locale} className="min-h-full w-full" style={{ background: th.bg, color: th.fg, fontFamily: th.fontFamily }}>
      <div className="mx-auto w-full max-w-md pb-10">
        <div className="relative">
          <div
            className="h-36 w-full bg-cover bg-center sm:rounded-b-3xl"
            style={{
              backgroundColor: th.primary,
              backgroundImage: profile.coverUrl
                ? `url(${profile.coverUrl})`
                : `linear-gradient(135deg, ${th.primary}, ${th.primary}99 60%, ${th.dark ? "#000" : "#fff"}55)`,
            }}
          />
          {isPublic && (
            <button
              onClick={onShare}
              aria-label={t.publicProfile.share}
              className="absolute top-3 end-3 rounded-full bg-black/30 p-2 text-white backdrop-blur hover:bg-black/40"
            >
              <Share2 className="size-4" />
            </button>
          )}
          <div className="absolute -bottom-12 start-5">
            <div className="size-24 overflow-hidden rounded-full ring-4" style={{ background: th.card, ["--tw-ring-color" as string]: th.bg }}>
              {profile.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatarUrl} alt={profile.displayName} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center text-3xl font-semibold" style={{ color: th.primary }}>
                  {profile.displayName.trim().charAt(0).toUpperCase()}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-5 pt-14">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold leading-tight tracking-tight">{profile.displayName}</h1>
              {subtitle && <p className="mt-1 text-[15px]" style={{ color: th.muted }}>{subtitle}</p>}
              {profile.department && <p className="text-sm" style={{ color: th.muted }}>{profile.department}</p>}
            </div>
            {profile.organization && (
              <div className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: th.card, border: `1px solid ${th.border}` }}>
                {profile.organization.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.organization.logoUrl} alt="" className="size-4 rounded object-contain" />
                ) : (
                  <Building2 className="size-3.5" />
                )}
                {profile.organization.name}
              </div>
            )}
          </div>

          <div className="mt-6 space-y-7">{profile.sectionOrder.map((key) => sections[key]).filter(Boolean)}</div>

          <footer className="mt-10 flex items-center justify-center gap-3 text-xs" style={{ color: th.muted }}>
            <Link href="/" className="hover:underline">{t.publicProfile.poweredBy}</Link>
            <span>·</span>
            <Link href="/privacy" className="hover:underline">{t.publicProfile.privacy}</Link>
          </footer>
        </div>
      </div>

      {toast && (
        <div className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit rounded-full bg-black/85 px-4 py-2 text-sm text-white">{toast}</div>
      )}
      {isPublic && exchangeOpen && (
        <ExchangeSheet profile={profile} source={source} theme={th} vcfHref={vcfHref} onClose={() => setExchangeOpen(false)} />
      )}
    </div>
  );
}
