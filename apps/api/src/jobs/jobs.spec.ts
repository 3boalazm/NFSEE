import { describe, expect, it } from 'vitest';
import { dayKeyIn, endOfDayIn } from '../common/time.js';
import { followUpDigestEmail, orderStatusEmail, privacyVerifyEmail } from '../mail/templates-ops.js';
import { fingerprint } from '../monitoring/monitoring.module.js';
import { canTransition, priceFor } from '../orders/orders.module.js';

describe('time helpers', () => {
  it('end of day is computed in Cairo, not UTC', () => {
    // 23:30 UTC on Jan 10 is already Jan 11 in Cairo (UTC+2)
    const at = new Date('2027-01-10T23:30:00Z');
    expect(dayKeyIn('Africa/Cairo', at)).toBe('2027-01-11');
    expect(endOfDayIn('Africa/Cairo', at).toISOString()).toBe('2027-01-11T21:59:59.999Z');
  });

  it('end of day in UTC', () => {
    expect(endOfDayIn('UTC', new Date('2027-03-05T08:00:00Z')).toISOString()).toBe('2027-03-05T23:59:59.999Z');
  });
});

describe('orders', () => {
  it('allows only forward moves and cancel before shipping', () => {
    expect(canTransition('PENDING', 'CONFIRMED')).toBe(true);
    expect(canTransition('IN_PRODUCTION', 'CANCELLED')).toBe(true);
    expect(canTransition('SHIPPED', 'CANCELLED')).toBe(false);
    expect(canTransition('DELIVERED', 'PENDING')).toBe(false);
    expect(canTransition('PENDING', 'SHIPPED')).toBe(false);
  });

  it('prices in piastres with shipping', () => {
    const p = priceFor('PVC_STANDARD', 3);
    expect(p.total).toBe(p.unitPrice * 3 + p.shipping);
    expect(p.currency).toBe('EGP');
    expect(() => priceFor('SECURE', 1)).toThrow();
  });
});

describe('error fingerprint', () => {
  it('groups the same bug across ids and numbers', () => {
    const stack = 'Error: x\n    at Foo.bar (/app/dist/x.js:10:5)\n    at node:internal/y';
    const a = fingerprint({ source: 'api', name: 'Error', message: 'Card cmabc1234567890abcdefghij not found (42)', stack, route: 'GET /cards/aB3dE5gH7jK9' });
    const b = fingerprint({ source: 'api', name: 'Error', message: 'Card cmxyz0987654321zyxwvutsrqp not found (7)', stack, route: 'GET /cards/Zz9yY8xX7wW6' });
    const c = fingerprint({ source: 'api', name: 'TypeError', message: 'Card cmxyz0987654321zyxwvutsrqp not found (7)', stack, route: 'GET /cards/x' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('ops emails', () => {
  it('follow-up digest escapes names and shows the overflow', () => {
    const m = followUpDigestEmail('en', {
      items: [{ name: '<b>Ali</b>', detail: 'CEO · Acme', dueAt: new Date('2027-01-01T10:00:00Z') }],
      total: 3,
      listUrl: 'https://x/dashboard/contacts?followUp=due',
      settingsUrl: 'https://x/dashboard/settings',
      timeZone: 'Africa/Cairo',
    });
    expect(m.subject).toBe('You have 3 follow-ups today');
    expect(m.html).toContain('&lt;b&gt;Ali&lt;/b&gt;');
    expect(m.html).toContain('And 2 more.');
  });

  it('Arabic emails are RTL', () => {
    expect(privacyVerifyEmail('ar', { verifyUrl: 'https://x/v?t=1', type: 'DELETE' }).html).toContain('dir="rtl"');
  });

  it('order email includes payment instructions only when given', () => {
    const base = { number: 'ORD-ABC123', status: 'PENDING', quantity: 2, total: 'EGP 770', orderUrl: 'https://x/o' };
    expect(orderStatusEmail('en', { ...base, paymentInstructions: 'InstaPay: nfsee@instapay' }).html).toContain('nfsee@instapay');
    expect(orderStatusEmail('en', base).html).not.toContain('How to pay');
  });
});
