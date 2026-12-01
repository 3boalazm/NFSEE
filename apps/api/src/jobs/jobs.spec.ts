import { describe, expect, it } from 'vitest';
import { dayKeyIn, endOfDayIn } from '../common/time.js';
import { followUpDigestEmail, orderStatusEmail, privacyVerifyEmail } from '../mail/templates-ops.js';
import { fingerprint } from '../monitoring/monitoring.module.js';
import { canTransition } from '../orders/orders.module.js';
import { DEFAULT_ORDER_SETTINGS, instructionsFor, mergeOrderSettings, quote, validateOrderSettings } from '../orders/order-settings.js';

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

  it('quotes in piastres with shipping, free shipping and limits', () => {
    const st = { ...DEFAULT_ORDER_SETTINGS, freeShippingFromQty: 10 };
    const p = quote(st, 'PVC_STANDARD', 3);
    expect(p.total).toBe(st.cardTypes.PVC_STANDARD.unitPrice * 3 + st.shipping);
    expect(quote(st, 'PVC_STANDARD', 10).shipping).toBe(0);
    expect(() => quote(st, 'SECURE', 1)).toThrow();
    expect(() => quote(st, 'PVC_STANDARD', st.maxQuantity + 1)).toThrow();
    const metalOff = { ...st, cardTypes: { ...st.cardTypes, METAL: { enabled: false, unitPrice: 1 } } };
    expect(() => quote(metalOff, 'METAL', 1)).toThrow();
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

describe('order settings', () => {
  const valid = () => JSON.parse(JSON.stringify(DEFAULT_ORDER_SETTINGS));

  it('accepts the defaults', () => {
    expect(validateOrderSettings(valid())).toEqual(DEFAULT_ORDER_SETTINGS);
  });

  it('lists every problem at once', () => {
    const s = valid();
    s.cardTypes.PVC_STANDARD.enabled = false;
    s.cardTypes.METAL.enabled = false;
    s.paymentMethods.INSTAPAY.enabled = true;
    s.shipping = -5;
    try {
      validateOrderSettings(s);
      throw new Error('should fail');
    } catch (e) {
      const msg = (e as { getResponse: () => { message: string[] } }).getResponse().message;
      expect(msg).toEqual(
        expect.arrayContaining([
          'Enable at least one card type',
          'Add payment details for InstaPay before enabling it',
          expect.stringContaining('Shipping'),
        ]),
      );
    }
  });

  it('requires a price for enabled card types and at least one payment method', () => {
    const s = valid();
    s.cardTypes.METAL.unitPrice = 0;
    s.paymentMethods.CASH_ON_DELIVERY.enabled = false;
    expect(() => validateOrderSettings(s)).toThrow();
  });

  it('merges older stored JSON over defaults', () => {
    const m = mergeOrderSettings({ shipping: 5000, cardTypes: { METAL: { unitPrice: 99900 } } });
    expect(m.shipping).toBe(5000);
    expect(m.cardTypes.METAL).toEqual({ enabled: true, unitPrice: 99900 });
    expect(m.cardTypes.PVC_STANDARD).toEqual(DEFAULT_ORDER_SETTINGS.cardTypes.PVC_STANDARD);
  });

  it('shows instructions in the viewer language with fallback', () => {
    const s = valid();
    s.paymentMethods.INSTAPAY = { enabled: true, instructionsEn: 'Pay to x@instapay', instructionsAr: '' };
    expect(instructionsFor(s, 'INSTAPAY', 'ar')).toBe('Pay to x@instapay');
    s.paymentMethods.INSTAPAY.instructionsAr = 'ادفع على x@instapay';
    expect(instructionsFor(s, 'INSTAPAY', 'ar')).toBe('ادفع على x@instapay');
    expect(instructionsFor(s, 'CASH_ON_DELIVERY', 'en')).toBeNull();
  });
});
