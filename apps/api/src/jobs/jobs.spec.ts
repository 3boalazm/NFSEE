import { describe, expect, it } from 'vitest';
import { dayKeyIn, endOfDayIn } from '../common/time.js';
import { followUpDigestEmail, orderStatusEmail, privacyVerifyEmail } from '../mail/templates-ops.js';
import { fingerprint } from '../monitoring/monitoring.module.js';
import { canTransition } from '../orders/orders.module.js';
import { requestLocale, translateErrorBody, translateMessage } from '../common/error-i18n.js';
import { cleanFileName, isOwnDesignUrl } from '../storage/storage.module.js';
import { DEFAULT_ORDER_SETTINGS, findMaterial, instructionsFor, mergeOrderSettings, quote, validateOrderSettings } from '../orders/order-settings.js';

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
    const pvc = findMaterial(st, 'pvc');
    const p = quote(st, pvc, 3);
    expect(p.total).toBe(pvc.unitPrice * 3 + st.shipping);
    expect(quote(st, pvc, 10).shipping).toBe(0);
    expect(() => quote(st, pvc, st.maxQuantity + 1)).toThrow();
    expect(() => findMaterial(st, 'wood')).toThrow();
    const metalOff = { ...st, materials: st.materials.map((m) => (m.id === 'metal' ? { ...m, enabled: false } : m)) };
    expect(() => findMaterial(metalOff, 'metal')).toThrow();
    // older clients send cardType instead of materialId
    expect(findMaterial(st, undefined, 'METAL').id).toBe('metal');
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

  it('accepts a new material with an uploaded image', () => {
    const s = valid();
    s.materials.push({ id: 'wood', nameEn: 'Wood', nameAr: 'خشب', unitPrice: 50000, imageUrl: 'https://x.public.blob.vercel-storage.com/images/a.webp', enabled: true });
    expect(validateOrderSettings(s).materials).toHaveLength(3);
  });

  it('lists every problem at once', () => {
    const s = valid();
    s.materials = s.materials.map((m: object) => ({ ...m, enabled: false }));
    s.materials.push({ id: 'pvc', nameEn: '', nameAr: '', unitPrice: 1, imageUrl: 'javascript:alert(1)', enabled: false });
    s.paymentMethods.INSTAPAY.enabled = true;
    s.shipping = -5;
    try {
      validateOrderSettings(s);
      throw new Error('should fail');
    } catch (e) {
      const msg = (e as { getResponse: () => { message: string[] } }).getResponse().message;
      expect(msg).toEqual(
        expect.arrayContaining([
          'Enable at least one material',
          'Material 3: add a name',
          'Material 3: duplicate id',
          'Material 3: image must be an uploaded image',
          'Add payment details for InstaPay before enabling it',
          expect.stringContaining('Shipping'),
        ]),
      );
    }
  });

  it('requires a price for enabled materials and at least one payment method', () => {
    const s = valid();
    s.materials[1].unitPrice = 0;
    s.paymentMethods.CASH_ON_DELIVERY.enabled = false;
    expect(() => validateOrderSettings(s)).toThrow();
  });

  it('drops the old inventoryType field from stored materials', () => {
    const m = mergeOrderSettings({ materials: [{ id: 'wood', nameEn: 'Wood', nameAr: '', unitPrice: 1, imageUrl: null, enabled: true, inventoryType: 'METAL' }] });
    expect(m.materials[0]).not.toHaveProperty('inventoryType');
  });

  it('converts settings saved before materials existed', () => {
    const m = mergeOrderSettings({ shipping: 5000, cardTypes: { METAL: { unitPrice: 99900, enabled: false } } });
    expect(m.shipping).toBe(5000);
    expect(m.materials.find((x) => x.id === 'metal')).toMatchObject({ unitPrice: 99900, enabled: false });
    expect(m.materials.find((x) => x.id === 'pvc')).toEqual(DEFAULT_ORDER_SETTINGS.materials[0]);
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

describe('Arabic error messages', () => {
  it('translates fixed, dynamic and validation messages', () => {
    expect(translateMessage('Invalid code', 'ar')).toBe('الكود غلط');
    expect(translateMessage('You can order up to 50 cards at once', 'ar')).toBe('أقصى عدد في الطلب الواحد 50 كارت');
    expect(translateMessage('shipName must be longer than or equal to 2 characters', 'ar')).toBe('اسم المستلم: 2 حروف على الأقل');
    expect(translateMessage('email must be an email', 'ar')).toBe('الإيميل: اكتب إيميل صحيح');
    expect(translateMessage('property foo should not exist', 'ar')).toBe('الحقل foo مش مسموح بيه');
  });

  it('keeps English for English visitors and unknown messages', () => {
    expect(translateMessage('Invalid code', 'en')).toBe('Invalid code');
    expect(translateMessage('Some brand new message', 'ar')).toBe('Some brand new message');
  });

  it('translates arrays in error bodies and picks the locale from cookie, then header', () => {
    expect(translateErrorBody({ statusCode: 400, message: ['Invalid code', 'x'] }, 'ar')).toEqual({ statusCode: 400, message: ['الكود غلط', 'x'] });
    expect(requestLocale({ headers: {}, cookies: { nfsee_locale: 'ar' } })).toBe('ar');
    expect(requestLocale({ headers: { 'accept-language': 'ar-EG,ar;q=0.9' } })).toBe('ar');
    expect(requestLocale({ headers: { 'accept-language': 'ar-EG' }, cookies: { nfsee_locale: 'en' } })).toBe('en');
  });
});

describe('order logo files', () => {
  it('keeps readable (Arabic) names and strips path and control characters', () => {
    const latin1 = (v: string) => Buffer.from(v, 'utf8').toString('latin1'); // how multer hands names over
    expect(cleanFileName(latin1('شعار الشركة.png'), 'png')).toBe('شعار الشركة.png');
    expect(cleanFileName(latin1('../../etc/passwd'), 'pdf')).toBe('.. .. etc passwd');
    expect(cleanFileName(undefined, 'pdf')).toBe('logo.pdf');
  });

  it('only accepts files this platform stored', () => {
    expect(isOwnDesignUrl('https://abc123.public.blob.vercel-storage.com/designs/0f1e-2a.png')).toBe(true);
    expect(isOwnDesignUrl('/api/uploads/0f1e-2a.pdf')).toBe(true);
    expect(isOwnDesignUrl('https://abc123.public.blob.vercel-storage.com/images/0f1e.png')).toBe(false);
    expect(isOwnDesignUrl('https://evil.example/designs/x.png')).toBe(false);
    expect(isOwnDesignUrl('javascript:alert(1)')).toBe(false);
  });
});
