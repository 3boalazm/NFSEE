import {
  BadRequestException,
  Body,
  Controller,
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
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser, PlatformAdmin } from '../common/auth.js';
import { activationCodeHash, newActivationCode, newCardToken } from '../common/crypto.js';
import { paginate, PageQuery } from '../common/pagination.js';
import { config } from '../config.js';
import { CardsModule, CardsService, cardUrls } from '../cards/cards.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { LEGACY_MATERIAL, OrderSettingsService } from '../orders/order-settings.js';
import {
  CardStatus,
  CardType,
  ChipType,
  OrgStatus,
  Prisma,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

class CreateBatchDto {
  @IsString() @MinLength(2) @MaxLength(80)
  name: string;

  @Type(() => Number) @IsInt() @Min(1) @Max(1000)
  quantity: number;

  @IsOptional() @IsEnum(ChipType) chip?: ChipType;
  /** Material from the admin catalog (/admin/settings). */
  @IsOptional() @IsString() @MaxLength(40) materialId?: string;
  /** Older clients: PVC_STANDARD / METAL map to the default materials. */
  @IsOptional() @IsEnum(CardType) type?: CardType;
  @IsOptional() @IsString() @MaxLength(300) notes?: string;
  /** Pre-allocate the whole batch to an organization (company order). */
  @IsOptional() @IsString() organizationId?: string;
}

class OrderBatchDto {
  @IsOptional() @IsEnum(ChipType) chip?: ChipType;
  @IsOptional() @IsString() @MaxLength(300) notes?: string;
}

class CardsQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(60) q?: string;
  @IsOptional() @IsEnum(CardStatus) status?: CardStatus;
  @IsOptional() @IsString() batchId?: string;
  @IsOptional() @IsString() @MaxLength(40) materialId?: string;
}

class SearchQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

class AuditQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(60) action?: string;
  @IsOptional() @IsString() @MaxLength(40) entityType?: string;
  @IsOptional() @IsString() entityId?: string;
  @IsOptional() @IsString() organizationId?: string;
}

class AllocateDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString()
  organizationId: string | null;
}

class UpdateUserDto {
  @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @IsOptional() @IsBoolean() isPlatformAdmin?: boolean;
}

class UpdateOrgStatusDto {
  @IsEnum(OrgStatus) status: OrgStatus;
}


@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly orderSettings: OrderSettingsService,
  ) {}

  /** Unclaimed stock per material: free to allocate vs. already reserved for orders. */
  async stock() {
    const [settings, rows] = await Promise.all([
      this.orderSettings.get(),
      this.prisma.card.groupBy({
        by: ['materialId', 'orderId'],
        where: { status: 'UNASSIGNED' },
        _count: { _all: true },
      }),
    ]);
    const byMaterial = new Map<string, { available: number; reserved: number }>();
    for (const r of rows) {
      const key = r.materialId ?? 'pvc';
      const e = byMaterial.get(key) ?? { available: 0, reserved: 0 };
      if (r.orderId) e.reserved += r._count._all;
      else e.available += r._count._all;
      byMaterial.set(key, e);
    }
    const known = settings.materials.map((m) => ({
      materialId: m.id,
      nameEn: m.nameEn || m.nameAr,
      nameAr: m.nameAr || m.nameEn,
      enabled: m.enabled,
      inCatalog: true,
      ...(byMaterial.get(m.id) ?? { available: 0, reserved: 0 }),
    }));
    // stock whose material was removed from the catalog
    const orphans = [...byMaterial.entries()]
      .filter(([id]) => !settings.materials.some((m) => m.id === id))
      .map(([id, v]) => ({ materialId: id, nameEn: id, nameAr: id, enabled: false, inCatalog: false, ...v }));
    return [...known, ...orphans];
  }

  async overview() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [users, orgs, cardsByStatus, contacts, exchanges30, opens30, openPrivacy] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.organization.count(),
      this.prisma.card.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.contact.count({ where: { deletedAt: null } }),
      this.prisma.contactExchange.count({ where: { createdAt: { gte: since } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'CARD_OPEN', createdAt: { gte: since } } }),
      this.prisma.privacyRequest.count({ where: { status: 'OPEN' } }),
    ]);
    const cards = Object.fromEntries(cardsByStatus.map((r) => [r.status, r._count._all]));
    const total = cardsByStatus.reduce((s, r) => s + r._count._all, 0);
    const claimed = total - (cards.UNASSIGNED ?? 0);
    return {
      users,
      organizations: orgs,
      cards: { total, ...cards },
      activationRate: claimed ? (cards.ACTIVE ?? 0) / claimed : 0,
      contacts,
      exchanges30,
      cardOpens30: opens30,
      openPrivacyRequests: openPrivacy,
    };
  }

  private async nextSerials(n: number) {
    const last = await this.prisma.card.findFirst({ where: { serial: { startsWith: 'NF-' } }, orderBy: { serial: 'desc' } });
    const start = last ? Number(last.serial.slice(3)) + 1 : 1;
    return Array.from({ length: n }, (_, i) => `NF-${String(start + i).padStart(6, '0')}`);
  }

  /**
   * Creates inventory for a production run. Activation codes are returned ONCE
   * (for printing on packaging) and only their HMAC is stored.
   */
  /**
   * Production run made for one order (e.g. custom print with the company logo): same material
   * as the order, exactly the cards still missing, reserved to that order right away so
   * auto-allocation can never hand them to another customer.
   */
  async createBatchForOrder(user: AuthUser, orderId: string, dto: OrderBatchDto, ip?: string) {
    const o = await this.prisma.cardOrder.findUnique({ where: { id: orderId }, include: { _count: { select: { cards: true } } } });
    if (!o) throw new NotFoundException('Order not found');
    if (!['CONFIRMED', 'IN_PRODUCTION'].includes(o.status)) {
      throw new BadRequestException('Make the batch after confirming the order and before shipping');
    }
    const missing = o.quantity - o._count.cards;
    if (missing <= 0) throw new BadRequestException('All cards are already allocated');
    const name = (o.materialName as { en?: string; ar?: string } | null) ?? {};
    const materialId = o.materialId ?? LEGACY_MATERIAL[o.cardType] ?? 'pvc';
    return this.createBatch(
      user,
      {
        name: `${o.number}${name.en || name.ar ? ` · ${name.en || name.ar}` : ''}`,
        quantity: missing,
        chip: dto.chip,
        notes: dto.notes,
        organizationId: o.organizationId ?? undefined,
        materialId,
      },
      ip,
      { orderId: o.id, material: { id: materialId, nameEn: name.en ?? materialId, nameAr: name.ar ?? name.en ?? materialId } },
    );
  }

  async createBatch(
    user: AuthUser,
    dto: CreateBatchDto,
    ip?: string,
    forOrder?: { orderId: string; material: { id: string; nameEn: string; nameAr: string } },
  ) {
    if (dto.organizationId) {
      const org = await this.prisma.organization.findUnique({ where: { id: dto.organizationId } });
      if (!org) throw new NotFoundException('Organization not found');
    }
    let material = forOrder?.material;
    if (!material) {
      const settings = await this.orderSettings.get();
      const materialId = dto.materialId ?? (dto.type ? LEGACY_MATERIAL[dto.type] : settings.materials[0]?.id);
      material = settings.materials.find((m) => m.id === materialId);
    }
    if (!material) throw new BadRequestException('Choose a material from Settings');
    const mat = material;
    const serials = await this.nextSerials(dto.quantity);
    const expiresAt = new Date(Date.now() + config.activationCodeTtlDays * 24 * 60 * 60 * 1000);
    const rows = serials.map((serial) => ({ serial, token: newCardToken(), code: newActivationCode() }));

    const batch = await this.prisma.$transaction(
      async (tx) => {
        const b = await tx.cardBatch.create({
          data: {
            name: dto.name,
            quantity: dto.quantity,
            chipType: dto.chip ?? 'NTAG215',
            cardType: dto.type ?? 'PVC_STANDARD',
            materialId: mat.id,
            materialName: { en: mat.nameEn || mat.nameAr, ar: mat.nameAr || mat.nameEn },
            notes: dto.notes,
            orderId: forOrder?.orderId ?? null,
          },
        });
        for (const r of rows) {
          await tx.card.create({
            data: {
              serial: r.serial,
              token: r.token,
              chip: b.chipType,
              type: b.cardType,
              materialId: mat.id,
              batchId: b.id,
              orderId: forOrder?.orderId ?? null,
              organizationId: dto.organizationId ?? null,
              activationCode: { create: { codeHash: activationCodeHash(r.code), expiresAt } },
            },
          });
        }
        await this.audit.log(
          {
            actorUserId: user.id,
            organizationId: dto.organizationId,
            action: forOrder ? 'order.batch.create' : 'inventory.batch.create',
            entityType: 'card_batch',
            entityId: b.id,
            meta: { quantity: dto.quantity, material: mat.id, orderId: forOrder?.orderId ?? null, first: serials[0], last: serials[serials.length - 1] },
            ip,
          },
          tx,
        );
        return b;
      },
      { timeout: 60_000 },
    );

    return {
      batch,
      // Encoding sheet: write nfcUrl to the chip (NDEF URI record), print qrUrl as QR + code on packaging.
      cards: rows.map((r) => ({ serial: r.serial, activationCode: r.code, ...cardUrls(r.token) })),
    };
  }

  batches() {
    return this.prisma.cardBatch.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { cards: true } }, order: { select: { id: true, number: true } } },
    });
  }

  async cards(q: CardsQuery) {
    const where: Prisma.CardWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.batchId) where.batchId = q.batchId;
    if (q.materialId) where.materialId = q.materialId;
    if (q.q) {
      where.OR = [
        { serial: { contains: q.q, mode: 'insensitive' } },
        { token: q.q },
        { owner: { email: { contains: q.q, mode: 'insensitive' } } },
        { organization: { name: { contains: q.q, mode: 'insensitive' } } },
      ];
    }
    const { skip, take, page, pageSize } = paginate(q);
    const [items, total] = await Promise.all([
      this.prisma.card.findMany({
        where,
        skip,
        take,
        orderBy: { serial: 'desc' },
        include: {
          owner: { select: { email: true, name: true } },
          organization: { select: { id: true, name: true } },
          activeProfile: { select: { slug: true, displayName: true } },
          activationCode: { select: { consumedAt: true, expiresAt: true } },
          batch: { select: { name: true, materialName: true } },
        },
      }),
      this.prisma.card.count({ where }),
    ]);
    return { items: items.map((c) => ({ ...c, ...cardUrls(c.token) })), total, page, pageSize };
  }

  /** Support flow: customer lost the packaging. Only for cards that were never claimed. */
  async regenerateCode(user: AuthUser, cardId: string, ip?: string) {
    const card = await this.prisma.card.findUnique({ where: { id: cardId } });
    if (!card) throw new NotFoundException();
    if (card.status !== 'UNASSIGNED') throw new BadRequestException('Card is already claimed');
    const code = newActivationCode();
    const expiresAt = new Date(Date.now() + config.activationCodeTtlDays * 24 * 60 * 60 * 1000);
    await this.prisma.activationCode.upsert({
      where: { cardId },
      create: { cardId, codeHash: activationCodeHash(code), expiresAt },
      update: { codeHash: activationCodeHash(code), expiresAt, consumedAt: null, consumedById: null },
    });
    await this.audit.log({ actorUserId: user.id, action: 'card.code.regenerate', entityType: 'card', entityId: cardId, ip });
    return { serial: card.serial, activationCode: code };
  }

  async allocate(user: AuthUser, cardId: string, organizationId: string | null, ip?: string) {
    const card = await this.prisma.card.findUnique({ where: { id: cardId } });
    if (!card) throw new NotFoundException();
    if (card.status !== 'UNASSIGNED') throw new BadRequestException('Only unclaimed inventory can be allocated');
    await this.prisma.card.update({ where: { id: cardId }, data: { organizationId } });
    await this.audit.log({
      actorUserId: user.id,
      organizationId,
      action: 'card.allocate',
      entityType: 'card',
      entityId: cardId,
      meta: { from: card.organizationId, to: organizationId },
      ip,
    });
    return { ok: true };
  }

  async users(q: SearchQuery) {
    const where: Prisma.UserWhereInput = q.q
      ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }] }
      : {};
    const { skip, take, page, pageSize } = paginate(q);
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { ownedCards: true, contacts: true, profiles: true } },
          memberships: { where: { status: 'ACTIVE' }, select: { role: true, organization: { select: { name: true } } } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async updateUser(admin: AuthUser, id: string, dto: UpdateUserDto, ip?: string) {
    if (id === admin.id && (dto.status === 'SUSPENDED' || dto.isPlatformAdmin === false)) {
      throw new BadRequestException('You cannot suspend or demote yourself');
    }
    const user = await this.prisma.user.update({ where: { id }, data: dto });
    if (dto.status === 'SUSPENDED') await this.prisma.session.deleteMany({ where: { userId: id } });
    await this.audit.log({ actorUserId: admin.id, action: 'admin.user.update', entityType: 'user', entityId: id, meta: Object.assign({}, dto) as Prisma.InputJsonObject, ip });
    return user;
  }

  async organizations(q: SearchQuery) {
    const where: Prisma.OrganizationWhereInput = q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {};
    const { skip, take, page, pageSize } = paginate(q);
    const [items, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { memberships: { where: { status: 'ACTIVE' } }, cards: true, contacts: true } } },
      }),
      this.prisma.organization.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async updateOrg(admin: AuthUser, id: string, status: OrgStatus, ip?: string) {
    const org = await this.prisma.organization.update({ where: { id }, data: { status } });
    await this.audit.log({ actorUserId: admin.id, organizationId: id, action: 'admin.org.status', entityType: 'organization', entityId: id, meta: { status }, ip });
    return org;
  }

  async auditLogs(q: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = {};
    if (q.action) where.action = { startsWith: q.action };
    if (q.entityType) where.entityType = q.entityType;
    if (q.entityId) where.entityId = q.entityId;
    if (q.organizationId) where.organizationId = q.organizationId;
    const { skip, take, page, pageSize } = paginate(q);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { email: true } }, organization: { select: { name: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }
}

@PlatformAdmin()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly cards: CardsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Post('card-batches')
  createBatch(@CurrentUser() user: AuthUser, @Body() dto: CreateBatchDto, @Req() req: AppRequest) {
    return this.admin.createBatch(user, dto, clientIp(req));
  }

  @Get('card-batches')
  batches() {
    return this.admin.batches();
  }

  @Post('orders/:id/batch')
  createBatchForOrder(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: OrderBatchDto, @Req() req: AppRequest) {
    return this.admin.createBatchForOrder(user, id, dto, clientIp(req));
  }

  @Get('inventory/stock')
  stock() {
    return this.admin.stock();
  }

  @Get('cards')
  listCards(@Query() q: CardsQuery) {
    return this.admin.cards(q);
  }

  @Post('cards/:id/activation-code')
  @HttpCode(200)
  regenerate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.admin.regenerateCode(user, id, clientIp(req));
  }

  @Post('cards/:id/allocate')
  @HttpCode(200)
  allocate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AllocateDto, @Req() req: AppRequest) {
    return this.admin.allocate(user, id, dto.organizationId ?? null, clientIp(req));
  }

  @Post('cards/:id/suspend')
  @HttpCode(200)
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.cards.setSuspended(user, id, true, clientIp(req));
  }

  @Post('cards/:id/reactivate')
  @HttpCode(200)
  reactivate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.cards.setSuspended(user, id, false, clientIp(req));
  }

  @Get('users')
  users(@Query() q: SearchQuery) {
    return this.admin.users(q);
  }

  @Patch('users/:id')
  updateUser(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserDto, @Req() req: AppRequest) {
    return this.admin.updateUser(user, id, dto, clientIp(req));
  }

  @Get('organizations')
  organizations(@Query() q: SearchQuery) {
    return this.admin.organizations(q);
  }

  @Patch('organizations/:id')
  updateOrg(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateOrgStatusDto, @Req() req: AppRequest) {
    return this.admin.updateOrg(user, id, dto.status, clientIp(req));
  }

  @Get('audit-logs')
  auditLogs(@Query() q: AuditQuery) {
    return this.admin.auditLogs(q);
  }
}

@Module({ imports: [CardsModule, OrdersModule], controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
