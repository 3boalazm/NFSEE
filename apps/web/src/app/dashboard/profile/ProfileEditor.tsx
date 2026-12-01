"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
import { LINK_LABELS, LinkIcon } from "@/components/profile/LinkIcon";
import { ProfileView } from "@/components/profile/ProfileView";
import { PRESET_SWATCH, THEME_PRESETS } from "@/components/profile/theme";
import { Badge, Button, CopyButton, ErrorText, Field, Input, Panel, Select, Textarea, cn } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { api, errorMessage, uploadImage } from "@/lib/api.client";
import type { LinkKind, Profile, ProfileLink, PublicProfile, Theme } from "@/lib/types";

const LINK_KINDS = Object.keys(LINK_LABELS) as LinkKind[];
const SECTION_KEYS = ["actions", "about", "contact", "links", "location"];
type Hideable = "phone" | "email" | "website" | "address" | "company" | "jobTitle" | "department" | "bio";

type Draft = Omit<Profile, "links" | "organization" | "_count" | "id" | "userId" | "organizationId" | "status" | "publishedAt">;
type DraftLink = Omit<ProfileLink, "id"> & { key: string };

function toDraft(p: Profile): Draft {
  return {
    slug: p.slug,
    displayName: p.displayName,
    jobTitle: p.jobTitle,
    company: p.company,
    department: p.department,
    bio: p.bio,
    phone: p.phone,
    email: p.email,
    website: p.website,
    address: p.address,
    mapUrl: p.mapUrl,
    avatarUrl: p.avatarUrl,
    coverUrl: p.coverUrl,
    locale: p.locale,
    theme: p.theme ?? {},
    sectionOrder: p.sectionOrder?.length ? p.sectionOrder : SECTION_KEYS,
    hiddenFields: p.hiddenFields ?? [],
    exchangeEnabled: p.exchangeEnabled,
  };
}

const toDraftLinks = (links: ProfileLink[]): DraftLink[] =>
  [...links].sort((a, b) => a.position - b.position).map((l) => ({ ...l, key: l.id }));

export function ProfileEditor({
  initial,
  myProfiles,
  welcome,
}: {
  initial: Profile;
  myProfiles: { id: string; displayName: string; organization: string | null }[];
  welcome: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [links, setLinks] = useState<DraftLink[]>(() => toDraftLinks(initial.links));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setDirty(true);
  };
  const setTheme = (patch: Partial<Theme>) => set("theme", { ...draft.theme, ...patch });
  const updateLinks = (fn: (ls: DraftLink[]) => DraftLink[]) => {
    setLinks(fn);
    setDirty(true);
  };

  const preview: PublicProfile = useMemo(() => {
    const hidden = new Set(draft.hiddenFields);
    const pick = (k: Hideable) => (hidden.has(k) ? null : (draft[k] as string | null) || null);
    return {
      slug: draft.slug,
      displayName: draft.displayName || "—",
      jobTitle: pick("jobTitle"),
      company: pick("company") ?? profile.organization?.name ?? null,
      department: pick("department"),
      bio: pick("bio"),
      phone: pick("phone"),
      email: pick("email"),
      website: pick("website"),
      address: pick("address"),
      mapUrl: hidden.has("address") ? null : draft.mapUrl,
      avatarUrl: draft.avatarUrl,
      coverUrl: draft.coverUrl,
      locale: draft.locale,
      theme: draft.theme,
      sectionOrder: draft.sectionOrder,
      exchangeEnabled: draft.exchangeEnabled,
      links: links
        .filter((l) => l.isVisible && l.url.trim())
        .map((l) => ({ id: l.key, kind: l.kind, label: l.label, url: l.url, isCta: l.isCta })),
      organization: profile.organization,
    };
  }, [draft, links, profile.organization]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { slug, ...rest } = draft;
      await api(`/profiles/${profile.id}`, {
        method: "PATCH",
        body: { ...rest, ...(slug !== profile.slug ? { slug } : {}) },
      });
      const updated = await api<Profile>(`/profiles/${profile.id}/links`, {
        method: "PUT",
        body: {
          links: links
            .filter((l) => l.url.trim())
            .map((l, i) => ({ kind: l.kind, label: l.label || null, url: l.url, isVisible: l.isVisible, isCta: l.isCta, position: i })),
        },
      });
      setProfile(updated);
      setDraft(toDraft(updated));
      setLinks(toDraftLinks(updated.links));
      setDirty(false);
      setSavedAt(Date.now());
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish() {
    setPublishing(true);
    setError(null);
    try {
      if (dirty) await save();
      const updated = await api<Profile>(`/profiles/${profile.id}/${profile.status === "PUBLISHED" ? "unpublish" : "publish"}`, { method: "POST" });
      setProfile((p) => ({ ...p, status: updated.status, publishedAt: updated.publishedAt }));
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPublishing(false);
    }
  }

  async function onUpload(field: "avatarUrl" | "coverUrl", file?: File) {
    if (!file) return;
    setError(null);
    try {
      set(field, await uploadImage(file));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const moveSection = (i: number, dir: -1 | 1) => {
    const next = [...draft.sectionOrder];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set("sectionOrder", next);
  };

  const toggleHidden = (k: Hideable) =>
    set("hiddenFields", draft.hiddenFields.includes(k) ? draft.hiddenFields.filter((x) => x !== k) : [...draft.hiddenFields, k]);

  const hideToggle = (field: Hideable) => {
    const hidden = draft.hiddenFields.includes(field);
    return (
      <button
        type="button"
        onClick={() => toggleHidden(field)}
        title={t.editor.hide}
        aria-pressed={hidden}
        className={cn("rounded-md p-1.5", hidden ? "bg-amber-50 text-amber-700" : "text-muted hover:bg-black/5")}
      >
        {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    );
  };

  const textField = (k: Hideable | "displayName" | "mapUrl", label: string, opts: { ltr?: boolean; type?: string; hideable?: boolean } = {}) => (
    <Field label={label}>
      <div className="flex items-center gap-1.5">
        <Input
          type={opts.type ?? "text"}
          dir={opts.ltr ? "ltr" : undefined}
          value={(draft[k] as string | null) ?? ""}
          onChange={(e) => set(k, e.target.value as never)}
        />
        {opts.hideable !== false && k !== "displayName" && k !== "mapUrl" && hideToggle(k as Hideable)}
      </div>
    </Field>
  );

  const sectionLabel: Record<string, string> = {
    actions: `${t.publicProfile.saveContact} / ${t.publicProfile.exchange}`,
    about: t.publicProfile.about,
    contact: t.publicProfile.contact,
    links: t.publicProfile.links,
    location: t.publicProfile.location,
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{t.editor.title}</h1>
          <Badge color={profile.status === "PUBLISHED" ? "green" : "amber"}>
            {profile.status === "PUBLISHED" ? t.editor.published : t.editor.draft}
          </Badge>
          {profile.organization && <Badge color="blue">{profile.organization.name}</Badge>}
          {myProfiles.length > 1 && (
            <Select value={profile.id} onChange={(e) => router.push(`/dashboard/profile?profile=${e.target.value}`)} className="h-8 text-xs">
              {myProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}{p.organization ? ` · ${p.organization}` : ""}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div className="flex items-center gap-2">
          {dirty ? (
            <span className="text-xs text-amber-700">{t.editor.unsaved}</span>
          ) : (
            savedAt && <span className="text-xs text-emerald-700">{t.common.saved}</span>
          )}
          <Button variant="secondary" onClick={togglePublish} loading={publishing}>
            {profile.status === "PUBLISHED" ? t.editor.unpublish : t.editor.publish}
          </Button>
          <Button onClick={save} loading={saving} disabled={!dirty}>{t.editor.saveChanges}</Button>
        </div>
      </div>

      {welcome && (
        <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {t.cards.testHint}
        </div>
      )}
      <ErrorText>{error}</ErrorText>

      <div className="mb-4 flex gap-1 rounded-lg bg-black/5 p-1 xl:hidden">
        {(["edit", "preview"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex-1 rounded-md py-1.5 text-sm font-medium", tab === k && "bg-surface shadow-sm")}>
            {k === "edit" ? t.common.edit : t.editor.preview}
          </button>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className={cn("space-y-6", tab === "preview" && "hidden xl:block")}>
          <Panel title={t.editor.basics}>
            <div className="mb-5 grid grid-cols-[auto_1fr] items-center gap-4">
              <label className="group relative size-20 cursor-pointer overflow-hidden rounded-full border border-border bg-background">
                {draft.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.avatarUrl} alt="" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="m-auto mt-6 size-7 text-muted" />
                )}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onUpload("avatarUrl", e.target.files?.[0])} />
              </label>
              <div className="space-y-2">
                <div className="text-sm font-medium">{t.editor.photo}</div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-black/[0.03]">
                    <ImagePlus className="size-4" /> {t.editor.cover}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onUpload("coverUrl", e.target.files?.[0])} />
                  </label>
                  {draft.avatarUrl && <Button size="sm" variant="ghost" onClick={() => set("avatarUrl", null)}>{t.common.remove} · {t.editor.photo}</Button>}
                  {draft.coverUrl && <Button size="sm" variant="ghost" onClick={() => set("coverUrl", null)}>{t.common.remove} · {t.editor.cover}</Button>}
                </div>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {textField("displayName", t.editor.displayName)}
              {textField("jobTitle", t.editor.jobTitle)}
              {textField("company", t.editor.company)}
              {textField("department", t.editor.department)}
            </div>
            <Field label={t.editor.bio} className="mt-4">
              <div className="flex items-start gap-1.5">
                <Textarea rows={3} maxLength={600} value={draft.bio ?? ""} onChange={(e) => set("bio", e.target.value)} />
                {hideToggle("bio")}
              </div>
            </Field>
          </Panel>

          <Panel title={t.editor.contactInfo}>
            <div className="grid gap-4 sm:grid-cols-2">
              {textField("phone", t.editor.phone, { ltr: true, type: "tel" })}
              {textField("email", t.editor.email, { ltr: true, type: "email" })}
              {textField("website", t.editor.website, { ltr: true, type: "url" })}
              {textField("address", t.editor.address)}
              {textField("mapUrl", t.editor.mapUrl, { ltr: true, type: "url" })}
            </div>
          </Panel>

          <Panel
            title={t.editor.links}
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  updateLinks((ls) => [
                    ...ls,
                    { key: crypto.randomUUID(), kind: "WEBSITE", label: null, url: "", isVisible: true, isCta: false, position: ls.length },
                  ])
                }
              >
                <Plus className="size-4" /> {t.editor.addLink}
              </Button>
            }
          >
            {links.length === 0 && <p className="text-sm text-muted">—</p>}
            <div className="space-y-3">
              {links.map((l, i) => (
                <div key={l.key} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted"><LinkIcon kind={l.kind} className="size-4" /></span>
                    <Select
                      value={l.kind}
                      onChange={(e) => updateLinks((ls) => ls.map((x) => (x.key === l.key ? { ...x, kind: e.target.value as LinkKind } : x)))}
                      className="h-9 text-sm"
                    >
                      {LINK_KINDS.map((k) => (
                        <option key={k} value={k}>{LINK_LABELS[k][locale]}</option>
                      ))}
                    </Select>
                    <div className="ms-auto flex items-center gap-0.5">
                      <button
                        type="button"
                        title={t.editor.cta}
                        aria-pressed={l.isCta}
                        onClick={() => updateLinks((ls) => ls.map((x) => (x.key === l.key ? { ...x, isCta: !x.isCta } : x)))}
                        className={cn("rounded-md p-1.5", l.isCta ? "text-amber-500" : "text-muted hover:bg-black/5")}
                      >
                        <Star className={cn("size-4", l.isCta && "fill-current")} />
                      </button>
                      <button
                        type="button"
                        title={t.editor.visible}
                        onClick={() => updateLinks((ls) => ls.map((x) => (x.key === l.key ? { ...x, isVisible: !x.isVisible } : x)))}
                        className="rounded-md p-1.5 text-muted hover:bg-black/5"
                      >
                        {l.isVisible ? <Eye className="size-4" /> : <EyeOff className="size-4 text-amber-700" />}
                      </button>
                      <button type="button" title={t.editor.moveUp} disabled={i === 0} onClick={() => updateLinks((ls) => { const n = [...ls]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="rounded-md p-1.5 text-muted hover:bg-black/5 disabled:opacity-30">
                        <ArrowUp className="size-4" />
                      </button>
                      <button type="button" title={t.editor.moveDown} disabled={i === links.length - 1} onClick={() => updateLinks((ls) => { const n = [...ls]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className="rounded-md p-1.5 text-muted hover:bg-black/5 disabled:opacity-30">
                        <ArrowDown className="size-4" />
                      </button>
                      <button type="button" title={t.common.remove} onClick={() => updateLinks((ls) => ls.filter((x) => x.key !== l.key))} className="rounded-md p-1.5 text-red-600 hover:bg-red-50">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_2fr]">
                    <Input
                      placeholder={`${t.editor.linkLabel} · ${t.common.optional}`}
                      maxLength={40}
                      value={l.label ?? ""}
                      onChange={(e) => updateLinks((ls) => ls.map((x) => (x.key === l.key ? { ...x, label: e.target.value } : x)))}
                    />
                    <Input
                      dir="ltr"
                      placeholder={t.editor.linkUrl}
                      value={l.url}
                      onChange={(e) => updateLinks((ls) => ls.map((x) => (x.key === l.key ? { ...x, url: e.target.value } : x)))}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title={t.editor.appearance}>
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-sm font-medium">{t.editor.theme}</div>
                <div className="flex flex-wrap gap-2">
                  {THEME_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTheme({ preset: p, primary: undefined })}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm capitalize",
                        (draft.theme.preset ?? (profile.organization ? "brand" : "minimal")) === p ? "border-foreground ring-1 ring-foreground" : "border-border",
                      )}
                    >
                      <span className="relative size-5 overflow-hidden rounded-full border border-black/10" style={{ background: PRESET_SWATCH[p].bg }}>
                        <span className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: p === "brand" ? profile.organization?.brandColor ?? PRESET_SWATCH[p].primary : PRESET_SWATCH[p].primary }} />
                      </span>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t.editor.accent}>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.theme.primary ?? "#111114"}
                      onChange={(e) => setTheme({ primary: e.target.value })}
                      className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-surface p-1"
                    />
                    {draft.theme.primary && <Button size="sm" variant="ghost" onClick={() => setTheme({ primary: undefined })}>×</Button>}
                  </div>
                </Field>
                <Field label={t.editor.font}>
                  <Select value={draft.theme.font ?? ""} onChange={(e) => setTheme({ font: e.target.value || undefined })} className="w-full">
                    <option value="">Auto</option>
                    <option value="inter">Inter</option>
                    <option value="cairo">Cairo</option>
                    <option value="serif">Serif</option>
                  </Select>
                </Field>
                <Field label={t.editor.buttons}>
                  <Select value={draft.theme.buttonStyle ?? "rounded"} onChange={(e) => setTheme({ buttonStyle: e.target.value as Theme["buttonStyle"] })} className="w-full">
                    <option value="rounded">Rounded</option>
                    <option value="pill">Pill</option>
                    <option value="square">Square</option>
                  </Select>
                </Field>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium">{t.editor.layout}</div>
                <ol className="space-y-1.5">
                  {draft.sectionOrder.map((s, i) => (
                    <li key={s} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                      <span>{i + 1}. {sectionLabel[s] ?? s}</span>
                      <span className="flex gap-0.5">
                        <button type="button" disabled={i === 0} onClick={() => moveSection(i, -1)} className="rounded p-1 hover:bg-black/5 disabled:opacity-30" aria-label={t.editor.moveUp}><ArrowUp className="size-4" /></button>
                        <button type="button" disabled={i === draft.sectionOrder.length - 1} onClick={() => moveSection(i, 1)} className="rounded p-1 hover:bg-black/5 disabled:opacity-30" aria-label={t.editor.moveDown}><ArrowDown className="size-4" /></button>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Panel>

          <Panel title={t.editor.privacy}>
            <div className="space-y-4">
              <label className="flex items-center gap-2.5 text-sm">
                <input type="checkbox" checked={draft.exchangeEnabled} onChange={(e) => set("exchangeEnabled", e.target.checked)} className="size-4" />
                {t.editor.exchangeEnabled}
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t.editor.profileLink} hint="a-z, 0-9, -">
                  <div className="ltr flex items-center rounded-lg border border-border bg-surface ps-3 text-sm text-muted">
                    <span>/p/</span>
                    <input
                      className="h-10 w-full bg-transparent pe-3 text-foreground outline-none"
                      value={draft.slug}
                      onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                    />
                  </div>
                </Field>
                <Field label={t.editor.locale}>
                  <Select value={draft.locale} onChange={(e) => set("locale", e.target.value as Draft["locale"])} className="w-full">
                    <option value="en">English</option>
                    <option value="ar">العربية</option>
                  </Select>
                </Field>
              </div>
              {profile.status === "PUBLISHED" && origin && (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="ltr rounded bg-black/5 px-2 py-1 text-xs">{`${origin}/p/${profile.slug}`}</code>
                  <CopyButton value={`${origin}/p/${profile.slug}`} label={t.common.copy} copiedLabel={t.common.copied} />
                  <Link href={`/p/${profile.slug}`} target="_blank" className="text-sm underline">{t.common.view}</Link>
                </div>
              )}
            </div>
          </Panel>
        </div>

        <div className={cn("xl:block", tab === "edit" && "hidden")}>
          <div className="sticky top-20">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{t.editor.preview}</div>
            <div className="mx-auto h-[720px] w-full max-w-[380px] overflow-y-auto rounded-[2rem] border-[6px] border-zinc-900 bg-zinc-900 shadow-xl">
              <div className="min-h-full overflow-hidden rounded-[1.6rem]">
                <ProfileView profile={preview} mode="preview" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
