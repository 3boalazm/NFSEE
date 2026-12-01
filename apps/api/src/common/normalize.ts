export function normalizeEmail(email?: string | null): string | null {
  const e = email?.trim().toLowerCase();
  return e ? e : null;
}

/** Digits only with a leading + kept; Egyptian local mobiles (01xxxxxxxxx) mapped to +20. */
export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  let p = phone.trim().replace(/[^\d+]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (/^01\d{9}$/.test(p)) p = '+2' + p;
  return p.replace(/\D/g, '').length >= 6 ? p : null;
}

const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'c', 'p', 'dashboard', 'login', 'logout', 'settings', 'help', 'support',
  'about', 'privacy', 'terms', 'invite', 'org', 'www', 'static', 'uploads', 'card', 'cards',
]);

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) && !RESERVED_SLUGS.has(slug);
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}
