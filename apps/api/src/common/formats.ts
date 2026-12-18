/** vCard 3.0 + CSV helpers (no dependencies). */

function vEscape(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export interface VCardInput {
  fullName: string;
  org?: string | null;
  title?: string | null;
  phone?: string | null;
  email?: string | null;
  url?: string | null;
  address?: string | null;
  note?: string | null;
  photoUrl?: string | null;
  socialUrls?: string[];
}

export function toVCard(c: VCardInput): string {
  const parts = c.fullName.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : '';
  const first = parts.join(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${vEscape(last)};${vEscape(first)};;;`,
    `FN:${vEscape(c.fullName)}`,
  ];
  if (c.org) lines.push(`ORG:${vEscape(c.org)}`);
  if (c.title) lines.push(`TITLE:${vEscape(c.title)}`);
  if (c.phone) lines.push(`TEL;TYPE=CELL:${vEscape(c.phone)}`);
  if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${vEscape(c.email)}`);
  if (c.url) lines.push(`URL:${vEscape(c.url)}`);
  for (const s of c.socialUrls ?? []) lines.push(`URL:${vEscape(s)}`);
  if (c.address) lines.push(`ADR;TYPE=WORK:;;${vEscape(c.address)};;;;`);
  if (c.photoUrl && /^https?:\/\//.test(c.photoUrl)) lines.push(`PHOTO;VALUE=URI:${c.photoUrl}`);
  if (c.note) lines.push(`NOTE:${vEscape(c.note)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n') + '\r\n';
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s: string;
  if (v instanceof Date) s = v.toISOString();
  else if (Array.isArray(v)) s = v.join('; ');
  else if (typeof v === 'object') s = JSON.stringify(v) ?? '';
  else if (typeof v === 'string') s = v;
  else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') s = String(v);
  else s = JSON.stringify(v) ?? '';
  // Prevent CSV/formula injection when opened in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  // BOM so Excel opens Arabic text as UTF-8
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
