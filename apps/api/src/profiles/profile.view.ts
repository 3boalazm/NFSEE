import type { Organization, Profile, ProfileLink } from '../generated/prisma/client.js';

export const DEFAULT_SECTION_ORDER = ['actions', 'about', 'contact', 'links', 'location'];

export type ProfileWithRelations = Profile & {
  links: ProfileLink[];
  organization?: Organization | null;
};

const HIDEABLE = ['phone', 'email', 'website', 'address', 'company', 'jobTitle', 'department', 'bio'] as const;

/** What a visitor is allowed to see. Hidden fields and invisible links are stripped server-side. */
export function toPublicProfile(p: ProfileWithRelations) {
  const hidden = new Set(Array.isArray(p.hiddenFields) ? (p.hiddenFields as string[]) : []);
  const pick = <K extends (typeof HIDEABLE)[number]>(k: K) => (hidden.has(k) ? null : p[k]);
  const org = p.organization;
  return {
    slug: p.slug,
    displayName: p.displayName,
    jobTitle: pick('jobTitle'),
    company: pick('company') ?? org?.name ?? null,
    department: pick('department'),
    bio: pick('bio'),
    phone: pick('phone'),
    email: pick('email'),
    website: pick('website'),
    address: pick('address'),
    mapUrl: hidden.has('address') ? null : p.mapUrl,
    avatarUrl: p.avatarUrl,
    coverUrl: p.coverUrl,
    locale: p.locale,
    theme: p.theme,
    sectionOrder:
      Array.isArray(p.sectionOrder) && p.sectionOrder.length ? p.sectionOrder : DEFAULT_SECTION_ORDER,
    exchangeEnabled: p.exchangeEnabled,
    links: p.links
      .filter((l) => l.isVisible)
      .sort((a, b) => a.position - b.position)
      .map((l) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, isCta: l.isCta })),
    organization: org
      ? { name: org.name, logoUrl: org.logoUrl, brandColor: org.brandColor, accentColor: org.accentColor }
      : null,
  };
}

export type PublicProfile = ReturnType<typeof toPublicProfile>;
