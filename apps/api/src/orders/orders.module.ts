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

const ORDERABLE_TYPES = ['PVC_STANDARD', 'METAL'] as const;

class CreateOrderDto {
  @IsIn(ORDERABLE_TYPES)
  cardType: (typeof ORDERABLE_TYPES)[number];

  @Type(() => Number) @IsInt() @Min(1) @Max(config.orders.maxQuantity)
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

export function priceFor(cardType: string, quantity: number) {
  const unitPrice = config.orders.unitPrice[cardType];
  if (!unitPrice) throw new BadRequestException('This card type is not available to order');
  const shipping = config.orders.shipping;
  return { unitPrice, shipping, total: unitPrice * quantity + shipping, currency: config.orders.currency };
}

function paymentMethods() {
  const m: { method: PaymentMethod; instructions: string | null }[] = [{ method: 'CASH_ON_DELIVERY', instructions: null }];
  if (config.orders.instapay) m.push({ method: 'INSTAPAY', instructions: config.orders.instapay });
  if (config.orders.bankTransfer) m.push({ method: 'BANK_TRANSFER', instructions: config.orders.bankTransfer });
  return m;
}

function paymentInstructions(order: Pick<CardOrder, 'paymentMethod' | 'number'>, locale: 'en' | 'ar'): string | null {
  const details = paymentMethods().find((m) => m.method === order.paymentMethod)?.instructions;
  if (!details) return null;
  return locale === 'ar'
    ? `طريقة الدفع:\n${details}\nاكتب رقم الطلب ${order.number} في ملاحظة التحويل.`
    : `How to pay:\n${details}\nPut order number ${order.number} in the transfer note.`;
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
  ) {}

  catalog() {
    return {
      currency: config.orders.currency,
      shipping: config.orders.shipping,
      maxQuantity: config.orders.maxQuantity,
      cardTypes: ORDERABLE_TYPES.map((t) => ({ type: t, unitPrice: config.orders.unitPrice[t]! })),
      paymentMethods: paymentMethods(),
    };
  }

  private orderUrl(id: string, admin = false) {
    return `${config.publicWebUrl}${admin ? '/admin/orders/' : '/dashboard/orders/'}${id}`;
  }

  private emailCustomer(order: CardOrder & { user: { email: string; locale: 'en' | 'ar' } }) {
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
        paymentInstructions: order.status === 'PENDING' ? paymentInstructions(order, locale) : null,
        tracking: order.status === 'SHIPPED' ? [order.carrier, order.trackingRef].filter(Boolean).join(' ') || null : null,
      }),
    });
  }

  async create(user: AuthUser, dto: CreateOrderDto, ip?: string) {
    if (!paymentMethods().some((m) => m.method === dto.paymentMethod)) {
      throw new BadRequestException('This payment method is not available');
    }
    if (dto.organizationId) await this.access.requireMember(user, dto.organizationId, 'ADMIN');
    const phone = normalizePhone(dto.shipPhone);
    if (!phone) throw new BadRequestException('Enter a valid phone number');
    const price = priceFor(dto.cardType, dto.quantity);

    let order: CardOrder | null = null;
    for (let attempt = 0; attempt < 3 && !order; attempt++) {
      try {
        order = await this.prisma.cardOrder.create({
          data: {
            number: `ORD-${randomString(6, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ')}`,
            userId: user.id,
            organizationId: dto.organizationId ?? null,
            cardType: dto.cardType,
            quantity: dto.quantity,
            ...price,
            paymentMethod: dto.paymentMethod,
            shipName: dto.shipName.trim(),
            shipPhone: phone,
            shipCity: dto.shipCity.trim(),
            shipAddress: dto.shipAddress.trim(),
            customerNote: dto.customerNote?.trim() || null,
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
    this.emailCustomer(full);
    await this.notifications.alertAdmins({
      type: 'order.new',
      subject: `New order ${order.number}: ${order.quantity} × ${order.cardType}`,
      lines: [
        `Customer: ${full.user.name ?? full.user.email}${full.organization ? ` (${full.organization.name})` : ''}`,
        `Total: ${formatMoney('en', order.total, order.currency)} · ${order.paymentMethod}`,
        `Ship to: ${order.shipCity}`,
      ],
      link: `/admin/orders/${order.id}`,
      cta: 'Open order',
      idempotencyKey: `order-new-${order.id}`,
    });
    return this.presentCustomer(full, full.user.locale);
  }

  /** Customer view: no internal notes. */
  private presentCustomer(o: CardOrder & { _count?: { cards: number } }, locale: 'en' | 'ar' = 'en') {
    const { adminNote: _note, ...rest } = this.present(o, locale);
    return rest;
  }

  private present(o: CardOrder & { _count?: { cards: number } }, locale: 'en' | 'ar' = 'en') {
    return {
      ...o,
      allocatedCards: o._count?.cards ?? 0,
      paymentInstructions: o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED' ? paymentInstructions(o, locale) : null,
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

  async listMine(user: AuthUser) {
    const items = await this.prisma.cardOrder.findMany({
      where: await this.visibleWhere(user),
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: ORDER_INCLUDE,
    });
    return items.map((o) => this.presentCustomer(o, o.user?.locale ?? 'en'));
  }

  async getMine(user: AuthUser, id: string) {
    const o = await this.prisma.cardOrder.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] }, include: ORDER_INCLUDE });
    if (!o) throw new NotFoundException();
    return this.presentCustomer(o, o.user?.locale ?? 'en');
  }

  async cancelMine(user: AuthUser, id: string, ip?: string) {
    const o = await this.getMine(user, id);
    if (o.status !== 'PENDING') throw new BadRequestException('Only orders that are not confirmed yet can be cancelled. Contact support.');
    return this.applyUpdate(user, o.id, { status: 'CANCELLED' }, ip, false);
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
    const [items, total, byStatus] = await Promise.all([
      this.prisma.cardOrder.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: ORDER_INCLUDE }),
      this.prisma.cardOrder.count({ where }),
      this.prisma.cardOrder.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      items: items.map((o) => this.present(o)),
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
        cards: { orderBy: { serial: 'asc' }, select: { id: true, serial: true, token: true, status: true, type: true, chip: true } },
      },
    });
    if (!o) throw new NotFoundException();
    const available = await this.prisma.card.count({ where: this.inventoryWhere(o) });
    return {
      ...this.present(o),
      cards: o.cards.map(({ token, ...c }) => ({ ...c, ...cardUrls(token) })),
      inventoryAvailable: available,
      allowedTransitions: TRANSITIONS[o.status],
    };
  }

  /** Unclaimed stock of the ordered type that isn't reserved for another order or organization. */
  private inventoryWhere(o: Pick<CardOrder, 'cardType' | 'organizationId'>): Prisma.CardWhereInput {
    return {
      status: 'UNASSIGNED',
      type: o.cardType,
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

  private async applyUpdate(actor: AuthUser, id: string, dto: AdminUpdateOrderDto, ip: string | undefined, isAdmin: boolean) {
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
        // put allocated, never-claimed cards back into stock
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
          meta: { ...dto },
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
    if (statusChanged) this.emailCustomer(updated);
    if (statusChanged && !isAdmin && dto.status === 'CANCELLED') {
      await this.notifications.alertAdmins({
        type: 'order.cancelled',
        subject: `Order ${o.number} was cancelled by the customer`,
        lines: [`${o.quantity} × ${o.cardType}`],
        link: `/admin/orders/${o.id}`,
        cta: 'Open order',
      });
    }
    const view = isAdmin ? this.present(updated, updated.user?.locale ?? 'en') : this.presentCustomer(updated, updated.user?.locale ?? 'en');
    return view;
  }

  /** Encoding / packing sheet for the allocated cards. */
  async encodingCsv(id: string) {
    const o = await this.adminGet(id);
    const rows = [['serial', 'nfc_url', 'qr_url', 'chip', 'type']];
    for (const c of o.cards) rows.push([c.serial, c.nfcUrl, c.qrUrl, c.chip, c.type]);
    return { filename: `${o.number}-encoding.csv`, csv: rows.map((r) => r.join(',')).join('\n') + '\n' };
  }
}

@Controller()
export class OrdersController {
  constructor(private readonly svc: OrdersService) {}

  @Get('orders/catalog')
  catalog() {
    return this.svc.catalog();
  }

  @Get('orders')
  listMine(@CurrentUser() user: AuthUser) {
    return this.svc.listMine(user);
  }

  @Post('orders')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto, @Req() req: AppRequest) {
    return this.svc.create(user, dto, clientIp(req));
  }

  @Get('orders/:id')
  getMine(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.getMine(user, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.svc.cancelMine(user, id, clientIp(req));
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

@Module({ imports: [CardsModule], controllers: [OrdersController], providers: [OrdersService] })
export class OrdersModule {}

