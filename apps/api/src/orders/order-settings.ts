import { BadRequestException, Injectable } from '@nestjs/common';
import { type AuthUser } from '../common/auth.js';
import { AuditService } from '../common/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Prices and payment methods for card orders, edited by platform admins in /admin/settings.
 * Stored as one JSON row (app_settings.key = "orders"); missing fields fall back to DEFAULTS.
 * Orders keep a copy of the prices they were placed at, so changes never touch existing orders.
 */

/** Card types older clients may still send; mapped to the default materials. */
export const ORDERABLE_TYPES = ['PVC_STANDARD', 'METAL'] as const;
export const LEGACY_MATERIAL: Record<string, string> = { PVC_STANDARD: 'pvc', METAL: 'metal' };
export const PAYMENT_METHODS = ['CASH_ON_DELIVERY', 'INSTAPAY', 'BANK_TRANSFER'] as const;
export type OrderableType = (typeof ORDERABLE_TYPES)[number];
export type SettingsPaymentMethod = (typeof PAYMENT_METHODS)[number];

/** A card material customers can pick (PVC, metal, wood, ...). */
export interface Material {
  /** stable id, a-z 0-9 and dashes */
  id: string;
  nameEn: string;
  nameAr: string;
  /** piastres */
  unitPrice: number;
  /** optional photo shown in the order form */
  imageUrl: string | null;
  enabled: boolean;
}

export interface PaymentMethodSetting {
  enabled: boolean;
  /** Shown to the customer after ordering (account number, InstaPay address, ...) */
  instructionsEn: string;
  instructionsAr: string;
}

export interface OrderSettings {
  currency: 'EGP';
  materials: Material[];
  /** piastres, per order */
  shipping: number;
  /** Orders with at least this many cards ship free. null = never. */
  freeShippingFromQty: number | null;
  maxQuantity: number;
  paymentMethods: Record<SettingsPaymentMethod, PaymentMethodSetting>;
}

export const DEFAULT_ORDER_SETTINGS: OrderSettings = {
  currency: 'EGP',
  materials: [
    { id: 'pvc', nameEn: 'PVC card', nameAr: 'كارت PVC', unitPrice: 35_000, imageUrl: null, enabled: true },
    { id: 'metal', nameEn: 'Metal card', nameAr: 'كارت معدن', unitPrice: 120_000, imageUrl: null, enabled: true },
  ],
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
const MAX_MATERIALS = 20;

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
  const pm = isObj(s['paymentMethods']) ? s['paymentMethods'] : {};
  let materials: Material[];
  if (Array.isArray(s['materials'])) {
    materials = (s['materials'] as unknown[]).filter(isObj).map((m) => {
      const { inventoryType: _old, ...rest } = { ...d.materials[0]!, ...(m as Partial<Material> & { inventoryType?: string }) };
      return rest;
    });
  } else if (isObj(s['cardTypes'])) {
    // settings saved before materials existed: { cardTypes: { PVC_STANDARD: {enabled, unitPrice}, METAL: {...} } }
    const ct = s['cardTypes'];
    const typeOf: Record<string, string> = { pvc: 'PVC_STANDARD', metal: 'METAL' };
    materials = d.materials.map((m) => {
      const old = ct[typeOf[m.id]!];
      return { ...m, ...(isObj(old) ? { enabled: old['enabled'] !== false, unitPrice: typeof old['unitPrice'] === 'number' ? old['unitPrice'] : m.unitPrice } : {}) };
    });
  } else {
    materials = d.materials.map((m) => ({ ...m }));
  }
  return {
    currency: 'EGP',
    materials,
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
  const pm = isObj(input['paymentMethods']) ? input['paymentMethods'] : {};

  const rawMaterials = Array.isArray(input['materials']) ? (input['materials'] as unknown[]) : [];
  if (rawMaterials.length > MAX_MATERIALS) errors.push(`Up to ${MAX_MATERIALS} materials`);
  const seen = new Set<string>();
  const materials: Material[] = rawMaterials.slice(0, MAX_MATERIALS).map((raw, i) => {
    const v = isObj(raw) ? raw : {};
    const nameEn = text(v['nameEn'], `Material ${i + 1} English name`, errors).slice(0, 60);
    const nameAr = text(v['nameAr'], `Material ${i + 1} Arabic name`, errors).slice(0, 60);
    const label = nameEn || nameAr || `Material ${i + 1}`;
    if (!nameEn && !nameAr) errors.push(`Material ${i + 1}: add a name`);
    const id = typeof v['id'] === 'string' ? v['id'] : '';
    if (!/^[a-z0-9-]{1,40}$/.test(id)) errors.push(`${label}: invalid id`);
    else if (seen.has(id)) errors.push(`${label}: duplicate id`);
    seen.add(id);
    const enabled = v['enabled'] === true;
    const img = v['imageUrl'];
    let imageUrl: string | null = null;
    if (img !== null && img !== undefined && img !== '') {
      if (typeof img !== 'string' || img.length > 500 || !(img.startsWith('https://') || /^\/api\/uploads\/[\w.-]+$/.test(img))) {
        errors.push(`${label}: image must be an uploaded image`);
      } else imageUrl = img;
    }
    return {
      id,
      nameEn,
      nameAr,
      unitPrice: money(v['unitPrice'], `${label} price`, errors, !enabled),
      imageUrl,
      enabled,
    };
  });
  if (!materials.some((m) => m.enabled)) errors.push('Enable at least one material');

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
  return { currency: 'EGP', materials, shipping, freeShippingFromQty, maxQuantity: mq as number, paymentMethods };
}

/** The enabled material for an order: by id, or (older clients) by card type mapped to the default materials. */
export function findMaterial(settings: OrderSettings, materialId?: string, cardType?: string): Material {
  const id = materialId ?? (cardType ? LEGACY_MATERIAL[cardType] : undefined);
  const m = settings.materials.find((x) => x.id === id);
  if (!m?.enabled) throw new BadRequestException('This material is not available to order');
  return m;
}

export function quote(settings: OrderSettings, material: Material, quantity: number) {
  const t = material;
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

  /** A material with unclaimed stock or open orders can be turned off, not removed. */
  private async assertRemovable(before: OrderSettings, next: OrderSettings) {
    const removed = before.materials.filter((m) => !next.materials.some((n) => n.id === m.id));
    const problems: string[] = [];
    for (const m of removed) {
      const [stock, open] = await Promise.all([
        this.prisma.card.count({ where: { materialId: m.id, status: 'UNASSIGNED' } }),
        this.prisma.cardOrder.count({ where: { materialId: m.id, status: { in: ['PENDING', 'CONFIRMED', 'IN_PRODUCTION'] } } }),
      ]);
      if (stock || open) {
        problems.push(
          `${m.nameEn || m.nameAr || m.id} still has ${stock} unclaimed card(s) and ${open} open order(s). Turn it off instead of removing it.`,
        );
      }
    }
    if (problems.length) throw new BadRequestException(problems);
  }

  async update(admin: AuthUser, input: unknown, ip?: string): Promise<OrderSettings> {
    const next = validateOrderSettings(input);
    const before = await this.get();
    await this.assertRemovable(before, next);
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
