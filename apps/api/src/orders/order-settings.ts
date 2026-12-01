import { BadRequestException, Injectable } from '@nestjs/common';
import { type AuthUser } from '../common/auth.js';
import { AuditService } from '../common/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Prices and payment methods for card orders, edited by platform admins in /admin/settings.
 * Stored as one JSON row (app_settings.key = "orders"); missing fields fall back to DEFAULTS.
 * Orders keep a copy of the prices they were placed at, so changes never touch existing orders.
 */

export const ORDERABLE_TYPES = ['PVC_STANDARD', 'METAL'] as const;
export const PAYMENT_METHODS = ['CASH_ON_DELIVERY', 'INSTAPAY', 'BANK_TRANSFER'] as const;
export type OrderableType = (typeof ORDERABLE_TYPES)[number];
export type SettingsPaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface CardTypeSetting {
  enabled: boolean;
  /** piastres */
  unitPrice: number;
}

export interface PaymentMethodSetting {
  enabled: boolean;
  /** Shown to the customer after ordering (account number, InstaPay address, ...) */
  instructionsEn: string;
  instructionsAr: string;
}

export interface OrderSettings {
  currency: 'EGP';
  cardTypes: Record<OrderableType, CardTypeSetting>;
  /** piastres, per order */
  shipping: number;
  /** Orders with at least this many cards ship free. null = never. */
  freeShippingFromQty: number | null;
  maxQuantity: number;
  paymentMethods: Record<SettingsPaymentMethod, PaymentMethodSetting>;
}

export const DEFAULT_ORDER_SETTINGS: OrderSettings = {
  currency: 'EGP',
  cardTypes: {
    PVC_STANDARD: { enabled: true, unitPrice: 35_000 },
    METAL: { enabled: true, unitPrice: 120_000 },
  },
  shipping: 7_000,
  freeShippingFromQty: null,
  maxQuantity: 500,
  paymentMethods: {
    CASH_ON_DELIVERY: { enabled: true, instructionsEn: '', instructionsAr: '' },
    INSTAPAY: { enabled: false, instructionsEn: '', instructionsAr: '' },
    BANK_TRANSFER: { enabled: false, instructionsEn: '', instructionsAr: '' },
  },
};

const MAX_PRICE = 10_000_000; // 100,000 EGP
const MAX_TEXT = 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function money(v: unknown, field: string, errors: string[], allowZero = true): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_PRICE || (!allowZero && v === 0)) {
    errors.push(`${field} must be a whole number of piastres between ${allowZero ? 0 : 1} and ${MAX_PRICE}`);
    return 0;
  }
  return v;
}

function text(v: unknown, field: string, errors: string[]): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string' || v.length > MAX_TEXT) {
    errors.push(`${field} must be text up to ${MAX_TEXT} characters`);
    return '';
  }
  return v.trim();
}

/** Merges stored (possibly partial or older) JSON over the defaults without validating. */
export function mergeOrderSettings(stored: unknown): OrderSettings {
  const s = isObj(stored) ? stored : {};
  const d = DEFAULT_ORDER_SETTINGS;
  const ct = isObj(s['cardTypes']) ? s['cardTypes'] : {};
  const pm = isObj(s['paymentMethods']) ? s['paymentMethods'] : {};
  return {
    currency: 'EGP',
    cardTypes: Object.fromEntries(
      ORDERABLE_TYPES.map((t) => [t, { ...d.cardTypes[t], ...(isObj(ct[t]) ? (ct[t] as Partial<CardTypeSetting>) : {}) }]),
    ) as OrderSettings['cardTypes'],
    shipping: typeof s['shipping'] === 'number' ? s['shipping'] : d.shipping,
    freeShippingFromQty:
      s['freeShippingFromQty'] === null || typeof s['freeShippingFromQty'] === 'number'
        ? (s['freeShippingFromQty'] as number | null)
        : d.freeShippingFromQty,
    maxQuantity: typeof s['maxQuantity'] === 'number' ? s['maxQuantity'] : d.maxQuantity,
    paymentMethods: Object.fromEntries(
      PAYMENT_METHODS.map((m) => [m, { ...d.paymentMethods[m], ...(isObj(pm[m]) ? (pm[m] as Partial<PaymentMethodSetting>) : {}) }]),
    ) as OrderSettings['paymentMethods'],
  };
}

/** Validates a full settings object from the admin console. Throws 400 with every problem listed. */
export function validateOrderSettings(input: unknown): OrderSettings {
  if (!isObj(input)) throw new BadRequestException('Settings must be an object');
  const errors: string[] = [];
  const ct = isObj(input['cardTypes']) ? input['cardTypes'] : {};
  const pm = isObj(input['paymentMethods']) ? input['paymentMethods'] : {};

  const cardTypes = {} as OrderSettings['cardTypes'];
  for (const t of ORDERABLE_TYPES) {
    const v = isObj(ct[t]) ? ct[t] : {};
    const enabled = v['enabled'] === true;
    cardTypes[t] = { enabled, unitPrice: money(v['unitPrice'], `${t} price`, errors, !enabled) };
  }
  if (!ORDERABLE_TYPES.some((t) => cardTypes[t].enabled)) errors.push('Enable at least one card type');

  const shipping = money(input['shipping'], 'Shipping', errors);
  const fs = input['freeShippingFromQty'];
  let freeShippingFromQty: number | null = null;
  if (fs !== null && fs !== undefined && fs !== '') {
    if (typeof fs !== 'number' || !Number.isInteger(fs) || fs < 1 || fs > 1000) errors.push('Free shipping quantity must be between 1 and 1000');
    else freeShippingFromQty = fs;
  }
  const mq = input['maxQuantity'];
  if (typeof mq !== 'number' || !Number.isInteger(mq) || mq < 1 || mq > 1000) errors.push('Max cards per order must be between 1 and 1000');

  const paymentMethods = {} as OrderSettings['paymentMethods'];
  for (const m of PAYMENT_METHODS) {
    const v = isObj(pm[m]) ? pm[m] : {};
    const p: PaymentMethodSetting = {
      enabled: v['enabled'] === true,
      instructionsEn: text(v['instructionsEn'], `${m} English instructions`, errors),
      instructionsAr: text(v['instructionsAr'], `${m} Arabic instructions`, errors),
    };
    if (p.enabled && m !== 'CASH_ON_DELIVERY' && !p.instructionsEn && !p.instructionsAr) {
      errors.push(`Add payment details for ${m === 'INSTAPAY' ? 'InstaPay' : 'bank transfer'} before enabling it`);
    }
    paymentMethods[m] = p;
  }
  if (!PAYMENT_METHODS.some((m) => paymentMethods[m].enabled)) errors.push('Enable at least one payment method');

  if (errors.length) throw new BadRequestException(errors);
  return { currency: 'EGP', cardTypes, shipping, freeShippingFromQty, maxQuantity: mq as number, paymentMethods };
}

export function quote(settings: OrderSettings, cardType: string, quantity: number) {
  const t = settings.cardTypes[cardType as OrderableType];
  if (!t?.enabled) throw new BadRequestException('This card type is not available to order');
  if (quantity > settings.maxQuantity) throw new BadRequestException(`You can order up to ${settings.maxQuantity} cards at once`);
  const shipping = settings.freeShippingFromQty !== null && quantity >= settings.freeShippingFromQty ? 0 : settings.shipping;
  return { unitPrice: t.unitPrice, shipping, total: t.unitPrice * quantity + shipping, currency: settings.currency };
}

/** Customer-facing instructions in the viewer's language, falling back to the other one. */
export function instructionsFor(settings: OrderSettings, method: string, locale: 'en' | 'ar'): string | null {
  const p = settings.paymentMethods[method as SettingsPaymentMethod];
  if (!p) return null;
  const text = locale === 'ar' ? p.instructionsAr || p.instructionsEn : p.instructionsEn || p.instructionsAr;
  return text || null;
}

const KEY = 'orders';

@Injectable()
export class OrderSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<OrderSettings> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: KEY } });
    return mergeOrderSettings(row?.value);
  }

  async update(admin: AuthUser, input: unknown, ip?: string): Promise<OrderSettings> {
    const next = validateOrderSettings(input);
    const before = await this.get();
    const value = next as unknown as object;
    await this.prisma.appSetting.upsert({
      where: { key: KEY },
      create: { key: KEY, value, updatedById: admin.id },
      update: { value, updatedById: admin.id },
    });
    await this.audit.log({ actorUserId: admin.id, action: 'settings.orders.update', entityType: 'app_setting', entityId: KEY, meta: { before, after: next } as object, ip });
    return next;
  }
}
