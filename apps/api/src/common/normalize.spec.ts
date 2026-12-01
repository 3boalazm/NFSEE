import { isValidSlug, normalizeEmail, normalizePhone, slugify } from './normalize.js';
import { toCsv, toVCard } from './formats.js';

describe('normalize', () => {
  it('normalizes emails', () => {
    expect(normalizeEmail('  Ahmed@Company.COM ')).toBe('ahmed@company.com');
    expect(normalizeEmail('')).toBeNull();
  });

  it('normalizes Egyptian and international phones to one key', () => {
    expect(normalizePhone('010 1111 2222')).toBe('+201011112222');
    expect(normalizePhone('+20 101-111-2222')).toBe('+201011112222');
    expect(normalizePhone('00201011112222')).toBe('+201011112222');
    expect(normalizePhone('12')).toBeNull();
  });

  it('validates slugs and blocks reserved words', () => {
    expect(isValidSlug('mustafa')).toBe(true);
    expect(isValidSlug('admin')).toBe(false);
    expect(isValidSlug('-bad')).toBe(false);
    expect(isValidSlug('ab')).toBe(false);
    expect(slugify('Mustafa Aboalazm!')).toBe('mustafa-aboalazm');
  });
});

describe('formats', () => {
  it('builds a vCard with escaped values', () => {
    const v = toVCard({ fullName: 'Sara Hassan', org: 'Acme, Inc', email: 's@a.test' });
    expect(v).toContain('FN:Sara Hassan');
    expect(v).toContain('N:Hassan;Sara;;;');
    expect(v).toContain(String.raw`ORG:Acme\, Inc`);
  });

  it('escapes CSV and blocks formula injection', () => {
    const csv = toCsv(['a', 'b'], [['=HYPERLINK("x")', 'x,y']]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"x,y"');
  });
});
