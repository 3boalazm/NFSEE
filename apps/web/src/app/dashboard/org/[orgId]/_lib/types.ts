import type { AnalyticsSummary, CardStatus, Locale, OrgRole } from "@/lib/types";

export type ContactOwnership = "PERSONAL" | "ORGANIZATION";

export interface Org {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  brandColor: string | null;
  accentColor: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  address: string | null;
  defaultLocale: Locale;
  contactOwnership: ContactOwnership;
  status: string;
  _count: { memberships: number; cards: number; contacts: number };
  myRole: OrgRole;
}

export interface Member {
  id: string;
  userId: string;
  role: OrgRole;
  status: "ACTIVE" | "REMOVED" | string;
  createdAt: string;
  user: {
    id: string;
    email: string;
    name: string | null;
    lastLoginAt: string | null;
    profiles: { id: string; slug: string; displayName: string; status: string; jobTitle: string | null; avatarUrl: string | null }[];
    ownedCards: { id: string; serial: string; status: CardStatus }[];
  };
}

export interface Invite {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
  createdAt: string;
}

export interface OrgProfile {
  id: string;
  slug: string;
  displayName: string;
  status: string;
  userId: string;
}

export interface TeamMemberStat {
  userId: string;
  name: string;
  email: string;
  role: OrgRole;
  profile: { id: string; slug: string; displayName: string } | null;
  cardOpens: number;
  views: number;
  exchanges: number;
  ctaClicks: number;
  contacts: number;
  exchangeRate: number;
}

export interface TeamAnalytics extends AnalyticsSummary {
  activeCards: number;
  members: TeamMemberStat[];
}
