// Shapes returned by the NestJS API (kept minimal; the API is the source of truth).

export type Locale = "en" | "ar";
export type LinkKind =
  | "WHATSAPP" | "CALL" | "EMAIL" | "WEBSITE" | "BOOKING" | "LINKEDIN" | "INSTAGRAM" | "FACEBOOK"
  | "X" | "TIKTOK" | "YOUTUBE" | "GITHUB" | "BEHANCE" | "PORTFOLIO" | "VIDEO" | "FILE" | "LOCATION" | "CUSTOM";

export type CardStatus = "UNASSIGNED" | "PENDING_ACTIVATION" | "ACTIVE" | "SUSPENDED" | "RETIRED";
export type ContactStatus = "NEW" | "CONTACTED" | "QUALIFIED" | "FOLLOW_UP" | "ARCHIVED";
export type ContactSource = "NFC_EXCHANGE" | "QR_EXCHANGE" | "LINK_EXCHANGE" | "MANUAL" | "IMPORT";
export type OrgRole = "ADMIN" | "MEMBER";

export interface Theme {
  preset?: string;
  primary?: string;
  background?: string;
  font?: string;
  buttonStyle?: "rounded" | "pill" | "square";
}

export interface PublicLink {
  id: string;
  kind: LinkKind;
  label: string | null;
  url: string;
  isCta: boolean;
}

export interface PublicProfile {
  slug: string;
  displayName: string;
  jobTitle: string | null;
  company: string | null;
  department: string | null;
  bio: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  mapUrl: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  locale: Locale;
  theme: Theme;
  sectionOrder: string[];
  exchangeEnabled: boolean;
  links: PublicLink[];
  organization: { name: string; logoUrl: string | null; brandColor: string | null; accentColor: string | null } | null;
}

export interface ProfileLink extends PublicLink {
  position: number;
  isVisible: boolean;
}

export interface Profile {
  id: string;
  userId: string;
  organizationId: string | null;
  slug: string;
  status: "DRAFT" | "PUBLISHED";
  displayName: string;
  jobTitle: string | null;
  company: string | null;
  department: string | null;
  bio: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  mapUrl: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  locale: Locale;
  theme: Theme;
  sectionOrder: string[];
  hiddenFields: string[];
  exchangeEnabled: boolean;
  publishedAt: string | null;
  links: ProfileLink[];
  organization: { id: string; name: string; logoUrl: string | null; brandColor: string | null; accentColor: string | null } | null;
  _count?: { activeCards: number; contacts: number };
}

export interface Me {
  id: string;
  email: string;
  name: string | null;
  locale: Locale;
  isPlatformAdmin: boolean;
  memberships: {
    id: string;
    role: OrgRole;
    organization: { id: string; name: string; slug: string; logoUrl: string | null; brandColor: string | null };
  }[];
  profiles: { id: string; slug: string; displayName: string; status: string; organizationId: string | null; avatarUrl: string | null }[];
  unreadNotifications: number;
  emailNewContacts: boolean;
  emailFollowUps: boolean;
}

export interface Card {
  id: string;
  token: string;
  serial: string;
  type: string;
  chip: string;
  status: CardStatus;
  label: string | null;
  organizationId: string | null;
  activatedAt: string | null;
  createdAt: string;
  nfcUrl: string;
  qrUrl: string;
  activeProfile: { id: string; slug: string; displayName: string; status: string } | null;
  owner: { id: string; email: string; name: string | null } | null;
  history?: { id: string; assignedAt: string; endedAt: string | null; reason: string | null; profile: { displayName: string; slug: string } }[];
}

export interface Contact {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  position: string | null;
  website: string | null;
  tags: string[];
  status: ContactStatus;
  source: ContactSource;
  followUpAt: string | null;
  createdAt: string;
  updatedAt: string;
  organizationId: string | null;
  owner?: { id: string; name: string | null; email: string };
  profile?: { id?: string; displayName: string; slug: string } | null;
}

export interface Activity {
  id: string;
  type: "CREATED" | "EXCHANGE" | "NOTE" | "STATUS_CHANGED" | "TAGS_CHANGED" | "FOLLOW_UP_SET" | "UPDATED";
  body: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; name: string | null; email: string } | null;
}

export interface ContactDetail extends Contact {
  activities: Activity[];
  exchanges: {
    id: string;
    source: string;
    createdAt: string;
    merged: boolean;
    payload: Record<string, string | null>;
    card: { serial: string } | null;
    consent: { purpose: string; policyVersion: string; text: string; grantedAt: string; withdrawnAt: string | null } | null;
  }[];
}

export interface AnalyticsSummary {
  range: { from: string; to: string };
  totals: {
    nfcOpens: number;
    qrOpens: number;
    profileViews: number;
    uniqueVisitors: number;
    contactSaves: number;
    exchangeStarts: number;
    exchanges: number;
    ctaClicks: number;
    shares: number;
    exchangeRate: number;
  };
  viewsBySource: Record<"NFC" | "QR" | "LINK" | "DIRECT", number>;
  ctas: Record<string, number>;
  series: { date: string; views: number; opens: number; exchanges: number }[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type OrderCardType = "PVC_STANDARD" | "METAL";
export type OrderStatus = "PENDING" | "CONFIRMED" | "IN_PRODUCTION" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type PaymentMethod = "CASH_ON_DELIVERY" | "INSTAPAY" | "BANK_TRANSFER";
export type PaymentStatus = "UNPAID" | "PAID" | "REFUNDED";

/** Money fields are in the smallest currency unit (piastres for EGP). */
export interface OrderCatalog {
  currency: string;
  shipping: number;
  /** orders with at least this many cards ship free; null = never */
  freeShippingFromQty: number | null;
  maxQuantity: number;
  /** admin-managed materials; name is already in the viewer's language */
  materials: { id: string; name: string; nameEn: string; nameAr: string; unitPrice: number; imageUrl: string | null }[];
  paymentMethods: { method: PaymentMethod; instructions: string | null }[];
}

export interface Order {
  id: string;
  number: string;
  cardType: OrderCardType;
  materialId: string | null;
  materialName: { en: string; ar: string } | null;
  materialImageUrl: string | null;
  logoUrl: string | null;
  logoName: string | null;
  logoType: string | null;
  quantity: number;
  unitPrice: number;
  shipping: number;
  total: number;
  currency: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  shipName: string;
  shipPhone: string;
  shipCity: string;
  shipAddress: string;
  customerNote: string | null;
  carrier: string | null;
  trackingRef: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  allocatedCards: number;
  /** Multi-line text; present while the order is unpaid and not cancelled. */
  paymentInstructions: string | null;
  organization: { id: string; name: string } | null;
  user: { email: string; name: string | null };
}
