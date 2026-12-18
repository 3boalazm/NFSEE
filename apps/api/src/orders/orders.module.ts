import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AccessService } from '../common/access.js';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser, PlatformAdmin } from '../common/auth.js';
import { randomString } from '../common/crypto.js';
import { normalizePhone } from '../common/normalize.js';
import { paginate, PageQuery } from '../common/pagination.js';
import { Throttle } from '../common/throttle.js';
import { config } from '../config.js';
import { CardsModule, cardUrls } from '../cards/cards.module.js';
import { isOwnDesignUrl } from '../storage/storage.module.js';
import {
  instructionsFor,
  findMaterial,
  LEGACY_MATERIAL,
  ORDERABLE_TYPES,
  type OrderSettings,
  OrderSettingsService,
  PAYMENT_METHODS,
  quote,
} from './order-settings.js';
import {
  type CardOrder,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.module.js';
import { formatMoney, orderStatusEmail } from '../mail/templates-ops.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';


const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;

/** Only files this platform stored can be attached (no hotlinking arbitrary URLs). */
function logoFields(dto: { logoUrl?: string | null; logoName?: string; logoType?: string }) {
  if (!dto.logoUrl) return { logoUrl: null, logoName: null, logoType: null };
  if (!isOwnDesignUrl(dto.logoUrl)) throw new BadRequestException('Upload the logo file again');
  return { logoUrl: dto.logoUrl, logoName: dto.logoName?.trim() || 'logo', logoType: dto.logoType ?? null };
}

class CreateOrderDto {
  /** Material id from GET /orders/catalog. */
  @IsOptional() @IsString() @MaxLength(40)
  materialId?: string;

  /** Older clients: picks the first enabled material using this inventory stock. */
  @IsOptional() @IsIn(ORDERABLE_TYPES)
  cardType?: (typeof ORDERABLE_TYPES)[number];

  // the configurable limit is enforced by quote()
  @Type(() => Number) @IsInt() @Min(1) @Max(1000)
  quantity: number;

  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  /** Order on behalf of an organization (org admins only); cards are allocated to it. */
  @IsOptional() @IsString()
  organizationId?: string;

  @IsString() @MinLength(2) @MaxLength(100)
  shipName: string;

  @IsString() @MinLength(6) @MaxLength(30)
  shipPhone: string;

  @IsString() @MinLength(2) @MaxLength(60)
  shipCity: string;

  @IsString() @MinLength(5) @MaxLength(300)
  shipAddress: string;

  @IsOptional() @IsString() @MaxLength(500)
  customerNote?: string;

  /** Logo / design file uploaded with POST /uploads/design. */
  @IsOptional() @IsString() @MaxLength(500)
  logoUrl?: string;

  @IsOptional() @IsString() @MaxLength(120)
  logoName?: string;

  @IsOptional() @IsIn(LOGO_TYPES)
  logoType?: (typeof LOGO_TYPES)[number];
}

class OrderLogoDto {
  /** null removes the logo */
  @IsOptional() @IsString() @MaxLength(500)
  logoUrl?: string | null;

  @IsOptional() @IsString() @MaxLength(120)
  logoName?: string;

  @IsOptional() @IsIn(LOGO_TYPES)
  logoType?: (typeof LOGO_TYPES)[number];
}

class AdminOrdersQuery extends PageQuery {
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
}

class AdminUpdateOrderDto {
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsEnum(PaymentStatus) paymentStatus?: PaymentStatus;
  @IsOptional() @IsString() @MaxLength(120) paymentRef?: string;
  @IsOptional() @IsString() @MaxLength(60) carrier?: string;
  @IsOptional() @IsString() @MaxLength(120) trackingRef?: string;
  @IsOptional() @IsString() @MaxLength(1000) adminNote?: string;
}

class AllocateDto {
  /** Specific serials (e.g. scanned while packing). Omit to auto-pick from inventory. */
  @IsOptional() @IsArray() @ArrayMaxSize(500) @Matches(/^NF-\d{6}$/, { each: true })
  serials?: string[];
}

/** Allowed status moves. Cancel is possible until the parcel leaves. */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PRODUCTION', 'CANCELLED'],
  IN_PRODUCTION: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Payment details shown to the customer, in their language. */
function paymentText(settings: OrderSettings, order: Pick<CardOrder, 'paymentMethod' | 'number'>, locale: 'en' | 'ar'): string | null {
  const details = instructionsFor(settings, order.paymentMethod, locale);
  if (!details) return null;
  return locale === 'ar'
    ? `طريقة الدفع:
${details}
اكتب رقم الطلب ${order.number} في ملاحظة التحويل.`
    : `How to pay:
${details}
Put order number ${order.number} in the transfer note.`;
}

/** Language picked in the web app (cookie forwarded on every call), if any. */
function uiLocale(req: AppRequest): 'en' | 'ar' | undefined {
  const c = req.cookies?.['nfsee_locale'];
  return c === 'ar' || c === 'en' ? c : undefined;
}

const ORDER_INCLUDE = {
  user: { select: { id: true, email: true, name: true, locale: true } },
  organization: { select: { id: true, name: true } },
  _count: { select: { cards: true } },
} satisfies Prisma.CardOrderInclude;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly settings: OrderSettingsService,
  ) {}

  /** The language the viewer is using now (UI cookie), else their saved account language. */
  private async localeOf(userId: string, viewer?: 'en' | 'ar'): Promise<'en' | 'ar'> {
    if (viewer) return viewer;
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { locale: true } });
    return u?.locale ?? 'en';
  }

  async catalog(user: AuthUser, viewer?: 'en' | 'ar') {
    const [settings, locale] = await Promise.all([this.settings.get(), this.localeOf(user.id, viewer)]);
    return {
      currency: settings.currency,
      shipping: settings.shipping,
      freeShippingFromQty: settings.freeShippingFromQty,
      maxQuantity: settings.maxQuantity,
      materials: settings.materials
        .filter((m) => m.enabled)
        .map((m) => ({
          id: m.id,
          name: (locale === 'ar' ? m.nameAr || m.nameEn : m.nameEn || m.nameAr) || m.id,
          nameEn: m.nameEn || m.nameAr,
          nameAr: m.nameAr || m.nameEn,
          unitPrice: m.unitPrice,
          imageUrl: m.imageUrl,
        })),
      paymentMethods: PAYMENT_METHODS.filter((m) => settings.paymentMethods[m].enabled).map((m) => ({
        method: m,
        instructions: instructionsFor(settings, m, locale),
      })),
    };
  }

  private orderUrl(id: string, admin = false) {
    return `${config.publicWebUrl}${admin ? '/admin/orders/' : '/dashboard/orders/'}${id}`;
  }

  private emailCustomer(order: CardOrder & { user: { email: string; locale: 'en' | 'ar' } }, settings: OrderSettings) {
    const locale = order.user.locale;
    this.mail.sendInBackground({
      to: order.user.email,
      tag: 'order',
      idempotencyKey: `order-${order.id}-${order.status}`,
      ...orderStatusEmail(locale, {
        number: order.number,
        status: order.status,
        quantity: order.quantity,
        total: formatMoney(locale, order.total, order.currency),
        orderUrl: this.orderUrl(order.id),
        paymentInstructions: order.status === 'PENDING' ? paymentText(settings, order, locale) : null,
        tracking: order.status === 'SHIPPED' ? [order.carrier, order.trackingRef].filter(Boolean).join(' ') || null : null,
      }),
    });
  }

  async create(user: AuthUser, dto: CreateOrderDto, ip?: string, viewer?: 'en' | 'ar') {
    const settings = await this.settings.get();
    if (!settings.paymentMethods[dto.paymentMethod as keyof OrderSettings['paymentMethods']]?.enabled) {
      throw new BadRequestException('This payment method is not available');
    }
    if (dto.organizationId) await this.access.requireMember(user, dto.organizationId, 'ADMIN');
    const phone = normalizePhone(dto.shipPhone);
    if (!phone) throw new BadRequestException('Enter a valid phone number');
    if (!dto.materialId && !dto.cardType) throw new BadRequestException('Choose a material');
    const material = findMaterial(settings, dto.materialId, dto.cardType);
    const price = quote(settings, material, dto.quantity);

    let order: CardOrder | null = null;
    for (let attempt = 0; attempt < 3 && !order; attempt++) {
      try {
        order = await this.prisma.cardOrder.create({
          data: {
            number: `ORD-${randomString(6, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ')}`,
            userId: user.id,
            organizationId: dto.organizationId ?? null,
            materialId: material.id,
            materialName: { en: material.nameEn || material.nameAr, ar: material.nameAr || material.nameEn },
            materialImageUrl: material.imageUrl,
            quantity: dto.quantity,
            ...price,
            paymentMethod: dto.paymentMethod,
            shipName: dto.shipName.trim(),
            shipPhone: phone,
            shipCity: dto.shipCity.trim(),
            shipAddress: dto.shipAddress.trim(),
            customerNote: dto.customerNote?.trim() || null,
            ...logoFields(dto),
          },
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    if (!order) throw new BadRequestException('Could not place the order, please try again');

    const full = await this.prisma.cardOrder.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_INCLUDE });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: order.organizationId,
      action: 'order.create',
      entityType: 'card_order',
      entityId: order.id,
      meta: { number: order.number, quantity: order.quantity, total: order.total },
      ip,
    });
    this.emailCustomer(full, settings);
    await this.notifications.alertAdmins({
      type: 'order.new',
      subject: `New order ${order.number}: ${order.quantity} × ${material.nameEn || material.nameAr}`,
      lines: [
        `Customer: ${full.user.name ?? full.user.email}${full.organization ? ` (${full.organization.name})` : ''}`,
        `Total: ${formatMoney('en', order.total, order.currency)} · ${order.paymentMethod}`,
        `Ship to: ${order.shipCity}`,
        order.logoUrl ? `Logo attached: ${order.logoName}` : 'No logo attached',
      ],
      link: `/admin/orders/${order.id}`,
      cta: 'Open order',
      idempotencyKey: `order-new-${order.id}`,
    });
    return this.presentCustomer(full, settings, await this.localeOf(user.id, viewer));
  }

  /** Customer view: no internal notes. */
  private presentCustomer(o: CardOrder & { _count?: { cards: number } }, settings: OrderSettings, locale: 'en' | 'ar' = 'en') {
    const { adminNote: _note, ...rest } = this.present(o, settings, locale);
    return rest;
  }

  private present(o: CardOrder & { _count?: { cards: number } }, settings: OrderSettings, locale: 'en' | 'ar' = 'en') {
    return {
      ...o,
      allocatedCards: o._count?.cards ?? 0,
      paymentInstructions: o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED' ? paymentText(settings, o, locale) : null,
    };
  }

  /** Orders the user placed, plus orders for organizations they administer. */
  private async visibleWhere(user: AuthUser): Promise<Prisma.CardOrderWhereInput> {
    const adminOf = await this.prisma.membership.findMany({
      where: { userId: user.id, status: 'ACTIVE', role: 'ADMIN' },
      select: { organizationId: true },
    });
    return { OR: [{ userId: user.id }, { organizationId: { in: adminOf.map((m) => m.organizationId) } }] };
  }

  async listMine(user: AuthUser, viewer?: 'en' | 'ar') {
    const items = await this.prisma.cardOrder.findMany({
      where: await this.visibleWhere(user),
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: ORDER_INCLUDE,
    });
    const [settings, locale] = await Promise.all([this.settings.get(), this.localeOf(user.id, viewer)]);
    return items.map((o) => this.presentCustomer(o, settings, locale));
  }

  async getMine(user: AuthUser, id: string, viewer?: 'en' | 'ar') {
    const o = await this.prisma.cardOrder.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] }, include: ORDER_INCLUDE });
    if (!o) throw new NotFoundException();
    const [settings, locale] = await Promise.all([this.settings.get(), this.localeOf(user.id, viewer)]);
    return this.presentCustomer(o, settings, locale);
  }

  /** Customer adds, replaces or removes the logo until production starts. */
  async setLogo(user: AuthUser, id: string, dto: OrderLogoDto, ip?: string, viewer?: 'en' | 'ar') {
    const o = await this.getMine(user, id, viewer);
    if (o.status !== 'PENDING' && o.status !== 'CONFIRMED') {
      throw new BadRequestException('The logo can no longer be changed because production has started. Contact support.');
    }
    const fields = logoFields(dto);
    await this.prisma.cardOrder.update({ where: { id: o.id }, data: fields });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: o.organizationId,
      action: fields.logoUrl ? 'order.logo.set' : 'order.logo.remove',
      entityType: 'card_order',
      entityId: o.id,
      meta: { name: fields.logoName },
      ip,
    });
    if (o.status === 'CONFIRMED') {
      await this.notifications.alertAdmins({
        type: 'order.logo',
        subject: `Order ${o.number}: logo ${fields.logoUrl ? 'updated' : 'removed'} by the customer`,
        lines: [fields.logoName ? `File: ${fields.logoName}` : 'No logo now'],
        link: `/admin/orders/${o.id}`,
        cta: 'Open order',
      });
    }
    return this.getMine(user, id, viewer);
  }

  async cancelMine(user: AuthUser, id: string, ip?: string, viewer?: 'en' | 'ar') {
    const o = await this.getMine(user, id);
    if (o.status !== 'PENDING') throw new BadRequestException('Only orders that are not confirmed yet can be cancelled. Contact support.');
    return this.applyUpdate(user, o.id, { status: 'CANCELLED' }, ip, false, viewer);
  }

  // ── admin ────────────────────────────────────────────────

  async adminList(q: AdminOrdersQuery) {
    const where: Prisma.CardOrderWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.q) {
      where.OR = [
        { number: { contains: q.q, mode: 'insensitive' } },
        { user: { email: { contains: q.q, mode: 'insensitive' } } },
        { user: { name: { contains: q.q, mode: 'insensitive' } } },
        { shipName: { contains: q.q, mode: 'insensitive' } },
        { shipPhone: { contains: q.q } },
        { organization: { name: { contains: q.q, mode: 'insensitive' } } },
      ];
    }
    const { skip, take, page, pageSize } = paginate(q);
    const settings = await this.settings.get();
    const [items, total, byStatus] = await Promise.all([
      this.prisma.cardOrder.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: ORDER_INCLUDE }),
      this.prisma.cardOrder.count({ where }),
      this.prisma.cardOrder.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      items: items.map((o) => this.present(o, settings)),
      total,
      page,
      pageSize,
      counts: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
    };
  }

  async adminGet(id: string) {
    const o = await this.prisma.cardOrder.findUnique({
      where: { id },
      include: {
        ...ORDER_INCLUDE,
        cards: { orderBy: { serial: 'asc' }, select: { id: true, serial: true, token: true, status: true, materialId: true, chip: true } },
      },
    });
    if (!o) throw new NotFoundException();
    const available = await this.prisma.card.count({ where: this.inventoryWhere(o) });
    return {
      ...this.present(o, await this.settings.get()),
      cards: o.cards.map(({ token, ...c }) => ({ ...c, ...cardUrls(token) })),
      inventoryAvailable: available,
      dedicatedCards: await this.prisma.card.count({ where: { orderId: o.id, batch: { orderId: o.id } } }),
      allowedTransitions: TRANSITIONS[o.status],
    };
  }

  /** Unclaimed stock of the ordered material that isn't reserved for another order or organization. */
  private inventoryWhere(o: Pick<CardOrder, 'materialId' | 'cardType' | 'organizationId'>): Prisma.CardWhereInput {
    return {
      status: 'UNASSIGNED',
      materialId: o.materialId ?? LEGACY_MATERIAL[o.cardType] ?? 'pvc',
      orderId: null,
      OR: [{ organizationId: null }, ...(o.organizationId ? [{ organizationId: o.organizationId }] : [])],
      activationCode: { is: { consumedAt: null } },
    };
  }

  async allocate(admin: AuthUser, id: string, dto: AllocateDto, ip?: string) {
    const o = await this.prisma.cardOrder.findUnique({ where: { id }, include: { _count: { select: { cards: true } } } });
    if (!o) throw new NotFoundException();
    if (!['CONFIRMED', 'IN_PRODUCTION'].includes(o.status)) {
      throw new BadRequestException('Allocate cards after confirming the order and before shipping');
    }
    const missing = o.quantity - o._count.cards;
    if (missing <= 0) throw new BadRequestException('All cards are already allocated');

    const result = await this.prisma.$transaction(async (tx) => {
      const where = this.inventoryWhere(o);
      const cards = dto.serials?.length
        ? await tx.card.findMany({ where: { ...where, serial: { in: dto.serials } }, select: { id: true, serial: true } })
        : await tx.card.findMany({ where, orderBy: { serial: 'asc' }, take: missing, select: { id: true, serial: true } });
      if (dto.serials?.length && cards.length !== new Set(dto.serials).size) {
        const found = new Set(cards.map((c) => c.serial));
        throw new BadRequestException(`Not available for this order: ${dto.serials.filter((s) => !found.has(s)).join(', ')}`);
      }
      if (cards.length > missing) throw new BadRequestException(`Only ${missing} more card(s) needed`);
      if (!cards.length) throw new BadRequestException('No matching cards in inventory. Create a batch first.');
      const updated = await tx.card.updateMany({
        where: { id: { in: cards.map((c) => c.id) }, orderId: null, status: 'UNASSIGNED' },
        data: { orderId: o.id, ...(o.organizationId ? { organizationId: o.organizationId } : {}) },
      });
      if (updated.count !== cards.length) throw new BadRequestException('Inventory changed, please retry');
      await this.audit.log(
        {
          actorUserId: admin.id,
          organizationId: o.organizationId,
          action: 'order.allocate',
          entityType: 'card_order',
          entityId: o.id,
          meta: { serials: cards.map((c) => c.serial) },
          ip,
        },
        tx,
      );
      return cards;
    });
    return { allocated: result.map((c) => c.serial), remaining: missing - result.length };
  }

  async releaseCard(admin: AuthUser, id: string, cardId: string, ip?: string) {
    const o = await this.prisma.cardOrder.findUnique({ where: { id } });
    if (!o) throw new NotFoundException();
    if (!['CONFIRMED', 'IN_PRODUCTION', 'CANCELLED'].includes(o.status)) throw new BadRequestException('Cards can no longer be released');
    const dedicated = await this.prisma.card.count({ where: { id: cardId, orderId: id, batch: { orderId: id } } });
    if (dedicated) throw new BadRequestException('This card was made for this order and cannot go back to general stock');
    const r = await this.prisma.card.updateMany({
      where: { id: cardId, orderId: id, status: 'UNASSIGNED' },
      data: { orderId: null, ...(o.organizationId ? { organizationId: null } : {}) },
    });
    if (!r.count) throw new BadRequestException('Card is not releasable');
    await this.audit.log({ actorUserId: admin.id, action: 'order.release_card', entityType: 'card_order', entityId: id, meta: { cardId }, ip });
    return { ok: true };
  }

  adminUpdate(admin: AuthUser, id: string, dto: AdminUpdateOrderDto, ip?: string) {
    return this.applyUpdate(admin, id, dto, ip, true);
  }

  private async applyUpdate(actor: AuthUser, id: string, dto: AdminUpdateOrderDto, ip: string | undefined, isAdmin: boolean, viewer?: 'en' | 'ar') {
    const o = await this.prisma.cardOrder.findUnique({ where: { id }, include: { _count: { select: { cards: true } } } });
    if (!o) throw new NotFoundException();
    if (!isAdmin && (dto.paymentStatus || dto.carrier || dto.trackingRef || dto.adminNote || dto.paymentRef)) {
      throw new ForbiddenException();
    }
    const now = new Date();
    const data: Prisma.CardOrderUpdateInput = {};
    const statusChanged = !!dto.status && dto.status !== o.status;

    if (statusChanged) {
      const to = dto.status!;
      if (!canTransition(o.status, to)) throw new BadRequestException(`Cannot move an order from ${o.status} to ${to}`);
      if (to === 'SHIPPED' && o._count.cards < o.quantity) {
        throw new BadRequestException(`Allocate all ${o.quantity} cards before shipping (${o._count.cards} allocated)`);
      }
      data.status = to;
      if (to === 'SHIPPED') data.shippedAt = now;
      if (to === 'DELIVERED') {
        data.deliveredAt = now;
        // the courier collected the cash
        if (o.paymentMethod === 'CASH_ON_DELIVERY' && o.paymentStatus === 'UNPAID' && !dto.paymentStatus) {
          data.paymentStatus = 'PAID';
          data.paidAt = now;
        }
      }
      if (to === 'CANCELLED') data.cancelledAt = now;
    }
    if (dto.paymentStatus && dto.paymentStatus !== o.paymentStatus) {
      data.paymentStatus = dto.paymentStatus;
      data.paidAt = dto.paymentStatus === 'PAID' ? now : o.paidAt;
    }
    for (const k of ['paymentRef', 'carrier', 'trackingRef', 'adminNote'] as const) {
      if (dto[k] !== undefined) data[k] = dto[k]?.trim() || null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (statusChanged && dto.status === 'CANCELLED') {
        // Cards made specially for this order (custom print) can't go to anyone else: retire them.
        await tx.card.updateMany({
          where: { orderId: o.id, status: 'UNASSIGNED', batch: { orderId: o.id } },
          data: { status: 'RETIRED' },
        });
        // Cards taken from general stock go back to it.
        await tx.card.updateMany({
          where: { orderId: o.id, status: 'UNASSIGNED' },
          data: { orderId: null, ...(o.organizationId ? { organizationId: null } : {}) },
        });
      }
      const u = await tx.cardOrder.update({ where: { id }, data, include: ORDER_INCLUDE });
      await this.audit.log(
        {
          actorUserId: actor.id,
          organizationId: o.organizationId,
          action: statusChanged ? `order.status.${dto.status!.toLowerCase()}` : 'order.update',
          entityType: 'card_order',
          entityId: o.id,
          meta: Object.assign({}, dto) as Prisma.InputJsonObject,
          ip,
        },
        tx,
      );
      if (statusChanged && isAdmin) {
        await this.notifications.notify(
          {
            userId: o.userId,
            type: 'order.status',
            title: `Order ${o.number}: ${dto.status!.replace('_', ' ').toLowerCase()}`,
            link: `/dashboard/orders/${o.id}`,
          },
          tx,
        );
      }
      return u;
    });
    const settings = await this.settings.get();
    if (statusChanged) this.emailCustomer(updated, settings);
    if (statusChanged && !isAdmin && dto.status === 'CANCELLED') {
      await this.notifications.alertAdmins({
        type: 'order.cancelled',
        subject: `Order ${o.number} was cancelled by the customer`,
        lines: [`${o.quantity} × ${(o.materialName as { en?: string } | null)?.en ?? o.cardType}`],
        link: `/admin/orders/${o.id}`,
        cta: 'Open order',
      });
    }
    const view = isAdmin ? this.present(updated, settings) : this.presentCustomer(updated, settings, await this.localeOf(actor.id, viewer));
    return view;
  }

  /** Encoding / packing sheet for the allocated cards. */
  async encodingCsv(id: string) {
    const o = await this.adminGet(id);
    const rows = [['serial', 'nfc_url', 'qr_url', 'chip', 'material']];
    for (const c of o.cards) rows.push([c.serial, c.nfcUrl, c.qrUrl, c.chip, c.materialId ?? '']);
    return { filename: `${o.number}-encoding.csv`, csv: rows.map((r) => r.join(',')).join('\n') + '\n' };
  }
}

@Controller()
export class OrdersController {
  constructor(private readonly svc: OrdersService) {}

  @Get('orders/catalog')
  catalog(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return this.svc.catalog(user, uiLocale(req));
  }

  @Get('orders')
  listMine(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return this.svc.listMine(user, uiLocale(req));
  }

  @Post('orders')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto, @Req() req: AppRequest) {
    return this.svc.create(user, dto, clientIp(req), uiLocale(req));
  }

  @Get('orders/:id')
  getMine(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.svc.getMine(user, id, uiLocale(req));
  }

  @Put('orders/:id/logo')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setLogo(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: OrderLogoDto, @Req() req: AppRequest) {
    return this.svc.setLogo(user, id, dto, clientIp(req), uiLocale(req));
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.svc.cancelMine(user, id, clientIp(req), uiLocale(req));
  }

  @PlatformAdmin()
  @Get('admin/orders')
  adminList(@Query() q: AdminOrdersQuery) {
    return this.svc.adminList(q);
  }

  @PlatformAdmin()
  @Get('admin/orders/:id')
  adminGet(@Param('id') id: string) {
    return this.svc.adminGet(id);
  }

  @PlatformAdmin()
  @Patch('admin/orders/:id')
  adminUpdate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminUpdateOrderDto, @Req() req: AppRequest) {
    return this.svc.adminUpdate(user, id, dto, clientIp(req));
  }

  @PlatformAdmin()
  @Post('admin/orders/:id/allocate')
  @HttpCode(200)
  allocate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AllocateDto, @Req() req: AppRequest) {
    return this.svc.allocate(user, id, dto, clientIp(req));
  }

  @PlatformAdmin()
  @Post('admin/orders/:id/cards/:cardId/release')
  @HttpCode(200)
  release(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('cardId') cardId: string, @Req() req: AppRequest) {
    return this.svc.releaseCard(user, id, cardId, clientIp(req));
  }

  @PlatformAdmin()
  @Get('admin/orders/:id/encoding.csv')
  async encoding(@Param('id') id: string, @Res() res: Response) {
    const { filename, csv } = await this.svc.encodingCsv(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}

@PlatformAdmin()
@Controller('admin/settings/orders')
export class OrderSettingsController {
  constructor(private readonly settings: OrderSettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  /** Full replace; the body is validated by validateOrderSettings (all problems returned at once). */
  @Put()
  update(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: AppRequest) {
    return this.settings.update(user, body, clientIp(req));
  }
}

@Module({
  imports: [CardsModule],
  controllers: [OrdersController, OrderSettingsController],
  providers: [OrdersService, OrderSettingsService],
  exports: [OrderSettingsService],
})
export class OrdersModule {}

