import {
  Briefcase,
  CalendarDays,
  FileText,
  Globe,
  Link2,
  Mail,
  MapPin,
  Phone,
  PlayCircle,
} from "lucide-react";
import type { LinkKind } from "@/lib/types";

// Brand marks as simple inline paths (lucide no longer ships brand icons).
const BRAND_PATHS: Partial<Record<LinkKind, string>> = {
  WHATSAPP:
    "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z",
  LINKEDIN:
    "M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6h.1a3.8 3.8 0 0 1 3.4-1.9c3.6 0 4.3 2.4 4.3 5.5v6.3ZM5.3 7.4a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2ZM7.1 20.5H3.5V9h3.6v11.5Z",
  INSTAGRAM:
    "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4Zm5.2-9.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 3.8c2.7 0 3 0 4 .1 2.7.1 4 1.4 4.1 4.1.1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.7-1.4 4-4.1 4.1-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.7-.1-4-1.4-4.1-4.1-.1-1-.1-1.3-.1-4s0-3 .1-4C4 5.3 5.3 4 8 3.9c1-.1 1.3-.1 4-.1ZM12 2C9.3 2 8.9 2 7.9 2 4.3 2.2 2.2 4.3 2.1 7.9 2 8.9 2 9.3 2 12s0 3.1.1 4.1c.2 3.6 2.2 5.7 5.8 5.8 1 .1 1.4.1 4.1.1s3.1 0 4.1-.1c3.6-.2 5.7-2.2 5.8-5.8.1-1 .1-1.4.1-4.1s0-3.1-.1-4.1c-.2-3.6-2.2-5.7-5.8-5.8C15.1 2 14.7 2 12 2Z",
  FACEBOOK:
    "M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z",
  X: "M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.4L5.4 21H2.3l7.2-8.3L1.9 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z",
  TIKTOK:
    "M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.7a5.8 5.8 0 1 0 4.9 5.7V9.1a7.4 7.4 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6Z",
  YOUTUBE:
    "M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8ZM9.8 15V9l5.8 3-5.8 3Z",
  GITHUB:
    "M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.4-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7 3.6 3.6 0 0 1 .1-2.7s.8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7a3.9 3.9 0 0 1 1 2.7c0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2Z",
  BEHANCE:
    "M8.2 11.3c.9-.4 1.4-1.1 1.4-2.2 0-2-1.5-2.6-3.3-2.6H1v11.1h5.4c2 0 3.9-1 3.9-3.2 0-1.4-.7-2.5-2.1-3.1ZM3.4 8.4h2.3c.9 0 1.7.2 1.7 1.3 0 .9-.6 1.3-1.5 1.3H3.4V8.4Zm2.5 7.4H3.4v-3h2.6c1 0 1.7.4 1.7 1.5s-.8 1.5-1.8 1.5ZM15.9 3.2h5.9v1.4h-5.9V3.2ZM23 13.7c0-2.4-1.4-4.4-4-4.4s-4.2 1.9-4.2 4.4 1.6 4.3 4.2 4.3c2 0 3.3-.9 3.9-2.8h-2c-.2.7-1.1 1.1-1.8 1.1-1.3 0-2-.8-2-2.1H23v-.5Zm-5.9-1c.1-1.1.8-1.8 1.9-1.8s1.7.7 1.8 1.8h-3.7Z",
};

const GENERIC: Partial<Record<LinkKind, typeof Globe>> = {
  CALL: Phone,
  EMAIL: Mail,
  WEBSITE: Globe,
  BOOKING: CalendarDays,
  PORTFOLIO: Briefcase,
  VIDEO: PlayCircle,
  FILE: FileText,
  LOCATION: MapPin,
  CUSTOM: Link2,
};

export function LinkIcon({ kind, className = "size-5" }: { kind: LinkKind; className?: string }) {
  const path = BRAND_PATHS[kind];
  if (path) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d={path} />
      </svg>
    );
  }
  const Icon = GENERIC[kind] ?? Link2;
  return <Icon className={className} aria-hidden="true" />;
}

export const LINK_LABELS: Record<LinkKind, { en: string; ar: string }> = {
  WHATSAPP: { en: "WhatsApp", ar: "واتساب" },
  CALL: { en: "Call", ar: "اتصال" },
  EMAIL: { en: "Email", ar: "بريد" },
  WEBSITE: { en: "Website", ar: "الموقع" },
  BOOKING: { en: "Book a meeting", ar: "حجز اجتماع" },
  LINKEDIN: { en: "LinkedIn", ar: "لينكدإن" },
  INSTAGRAM: { en: "Instagram", ar: "إنستجرام" },
  FACEBOOK: { en: "Facebook", ar: "فيسبوك" },
  X: { en: "X", ar: "X" },
  TIKTOK: { en: "TikTok", ar: "تيك توك" },
  YOUTUBE: { en: "YouTube", ar: "يوتيوب" },
  GITHUB: { en: "GitHub", ar: "GitHub" },
  BEHANCE: { en: "Behance", ar: "Behance" },
  PORTFOLIO: { en: "Portfolio", ar: "معرض الأعمال" },
  VIDEO: { en: "Video", ar: "فيديو" },
  FILE: { en: "File", ar: "ملف" },
  LOCATION: { en: "Location", ar: "الموقع الجغرافي" },
  CUSTOM: { en: "Link", ar: "رابط" },
};
