import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { Response } from 'express';
import { AccessService } from '../common/access.js';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser } from '../common/auth.js';
import { toCsv, toVCard } from '../common/formats.js';
import { normalizeEmail, normalizePhone } from '../common/normalize.js';
import { paginate, PageQuery } from '../common/pagination.js';
import {
  ContactSource,
  ContactStatus,
  Prisma,
  TrafficSource,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const toTags = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? [...new Set(value.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 20)
    : value;

class ContactFieldsDto {
  @IsOptional() @IsString() @MaxLength(120) company?: string | null;
  @IsOptional() @IsString() @MaxLength(120) position?: string | null;
  @IsOptional() @IsString() @MaxLength(30) phone?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsEmail()
  email?: string | null;

  @IsOptional() @IsString() @MaxLength(300) website?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(30, { each: true })
  @Transform(toTags)
  tags?: string[];

  @IsOptional() @IsEnum(ContactStatus)
  status?: ContactStatus;

  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate()
  followUpAt?: Date | null;
}

class CreateContactDto extends ContactFieldsDto {
  @IsString() @MinLength(1) @MaxLength(120)
  fullName: string;

  @IsOptional() @IsString()
  organizationId?: string;
}

class UpdateContactDto extends ContactFieldsDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120)
  fullName?: string;
}

class NoteDto {
  @IsString() @MinLength(1) @MaxLength(4000)
  body: string;
}

class ContactQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsEnum(ContactStatus) status?: ContactStatus;
  @IsOptional() @IsEnum(ContactSource) source?: ContactSource;
  @IsOptional() @IsString() @MaxLength(30) tag?: string;
  @IsOptional() @IsIn(['due', 'upcoming', 'none']) followUp?: 'due' | 'upcoming' | 'none';
  @IsOptional() @IsIn(['mine', 'org']) scope?: 'mine' | 'org';
  @IsOptional() @IsString() organizationId?: string;
  @IsOptional() @IsString() ownerUserId?: string;
  @IsOptional() @IsIn(['newest', 'oldest', 'name', 'followUp']) sort?: string;
}

export interface ExchangeCapture {
  profileId: string;
  ownerUserId: string;
  organizationId: string | null;
  source: TrafficSource;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  position?: string | null;
}

const SOURCE_MAP: Record<TrafficSource, ContactSource> = {
  NFC: 'NFC_EXCHANGE',
  QR: 'QR_EXCHANGE',
  LINK: 'LINK_EXCHANGE',
  DIRECT: 'LINK_EXCHANGE',
};

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  /** Same owner (or same org workspace) + same normalized email or phone ⇒ same person. */
  async findDuplicate(
    tx: Prisma.TransactionClient,
    scope: { ownerUserId: string; organizationId: string | null },
    email: string | null,
    phone: string | null,
  ) {
    const or: Prisma.ContactWhereInput[] = [];
    if (email) or.push({ emailNormalized: email });
    if (phone) or.push({ phoneNormalized: phone });
    if (!or.length) return null;
    return tx.contact.findFirst({
      where: {
        deletedAt: null,
        OR: or,
        ...(scope.organizationId
          ? { organizationId: scope.organizationId }
          : { ownerUserId: scope.ownerUserId, organizationId: null }),
      },
    });
  }

  /** Called inside the public exchange transaction. Returns the contact and whether it was merged. */
  async captureFromExchange(tx: Prisma.TransactionClient, c: ExchangeCapture) {
    const emailN = normalizeEmail(c.email);
    const phoneN = normalizePhone(c.phone);
    const dup = await this.findDuplicate(tx, c, emailN, phoneN);

    if (dup) {
      const contact = await tx.contact.update({
        where: { id: dup.id },
        data: {
          // fill gaps, never overwrite what the owner already curated
          email: dup.email ?? c.email ?? null,
          emailNormalized: dup.emailNormalized ?? emailN,
          phone: dup.phone ?? c.phone ?? null,
          phoneNormalized: dup.phoneNormalized ?? phoneN,
          company: dup.company ?? c.company ?? null,
          position: dup.position ?? c.position ?? null,
          status: dup.status === 'ARCHIVED' ? 'NEW' : dup.status,
        },
      });
      await tx.contactActivity.create({
        data: { contactId: dup.id, type: 'EXCHANGE', body: 'Shared their details again', meta: { source: c.source } },
      });
      return { contact, merged: true };
    }

    const contact = await tx.contact.create({
      data: {
        ownerUserId: c.ownerUserId,
        organizationId: c.organizationId,
        profileId: c.profileId,
        fullName: c.fullName,
        email: c.email ?? null,
        emailNormalized: emailN,
        phone: c.phone ?? null,
        phoneNormalized: phoneN,
        company: c.company ?? null,
        position: c.position ?? null,
        source: SOURCE_MAP[c.source],
      },
    });
    await tx.contactActivity.create({
      data: { contactId: contact.id, type: 'EXCHANGE', body: 'Shared their details via your profile', meta: { source: c.source } },
    });
    return { contact, merged: false };
  }

  private async buildWhere(user: AuthUser, q: ContactQuery): Promise<Prisma.ContactWhereInput> {
    const where: Prisma.ContactWhereInput = { deletedAt: null };
    if (q.scope === 'org' && q.organizationId) {
      await this.access.requireMember(user, q.organizationId, 'ADMIN');
      where.organizationId = q.organizationId;
      if (q.ownerUserId) where.ownerUserId = q.ownerUserId;
    } else {
      where.ownerUserId = user.id;
    }
    if (q.status) where.status = q.status;
    else where.status = { not: 'ARCHIVED' };
    if (q.source) where.source = q.source;
    if (q.tag) where.tags = { has: q.tag.toLowerCase() };
    if (q.followUp === 'due') where.followUpAt = { lte: endOfToday() };
    if (q.followUp === 'upcoming') where.followUpAt = { gt: endOfToday() };
    if (q.followUp === 'none') where.followUpAt = null;
    if (q.q) {
      const s = q.q.trim();
      where.OR = [
        { fullName: { contains: s, mode: 'insensitive' } },
        { email: { contains: s, mode: 'insensitive' } },
        { company: { contains: s, mode: 'insensitive' } },
        { position: { contains: s, mode: 'insensitive' } },
        { phone: { contains: s.replace(/\s/g, '') } },
      ];
    }
    return where;
  }

  private orderBy(sort?: string): Prisma.ContactOrderByWithRelationInput[] {
    switch (sort) {
      case 'oldest':
        return [{ createdAt: 'asc' }];
      case 'name':
        return [{ fullName: 'asc' }];
      case 'followUp':
        return [{ followUpAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }];
      default:
        return [{ createdAt: 'desc' }];
    }
  }

  async list(user: AuthUser, q: ContactQuery) {
    const where = await this.buildWhere(user, q);
    const { skip, take, page, pageSize } = paginate(q);
    const [items, total, tagRows] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        orderBy: this.orderBy(q.sort),
        skip,
        take,
        include: {
          owner: { select: { id: true, name: true, email: true } },
          profile: { select: { displayName: true, slug: true } },
        },
      }),
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where: { ownerUserId: user.id, deletedAt: null },
        select: { tags: true },
        take: 1000,
      }),
    ]);
    const allTags = [...new Set(tagRows.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
    return { items, total, page, pageSize, tags: allTags };
  }

  async get(user: AuthUser, id: string) {
    await this.access.requireContact(user, id);
    return this.prisma.contact.findUniqueOrThrow({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        profile: { select: { id: true, displayName: true, slug: true } },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { actor: { select: { id: true, name: true, email: true } } },
        },
        exchanges: {
          orderBy: { createdAt: 'desc' },
          include: {
            consent: { select: { purpose: true, policyVersion: true, text: true, grantedAt: true, withdrawnAt: true } },
            card: { select: { serial: true } },
          },
        },
      },
    });
  }

  async create(user: AuthUser, dto: CreateContactDto) {
    let organizationId: string | null = null;
    if (dto.organizationId) {
      await this.access.requireMember(user, dto.organizationId);
      const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: dto.organizationId } });
      organizationId = org.contactOwnership === 'ORGANIZATION' ? org.id : null;
    }
    const emailN = normalizeEmail(dto.email);
    const phoneN = normalizePhone(dto.phone);
    const duplicate = await this.findDuplicate(this.prisma, { ownerUserId: user.id, organizationId }, emailN, phoneN);

    const contact = await this.prisma.contact.create({
      data: {
        ownerUserId: user.id,
        organizationId,
        fullName: dto.fullName,
        email: dto.email || null,
        emailNormalized: emailN,
        phone: dto.phone || null,
        phoneNormalized: phoneN,
        company: dto.company || null,
        position: dto.position || null,
        website: dto.website || null,
        tags: dto.tags ?? [],
        status: dto.status ?? 'NEW',
        followUpAt: dto.followUpAt ?? null,
        source: 'MANUAL',
        activities: { create: { type: 'CREATED', actorUserId: user.id, body: 'Added manually' } },
      },
    });
    return { ...contact, possibleDuplicateId: duplicate?.id ?? null };
  }

  async update(user: AuthUser, id: string, dto: UpdateContactDto) {
    const before = await this.access.requireContact(user, id);
    const data: Prisma.ContactUpdateInput = {};
    const activities: Prisma.ContactActivityCreateManyContactInput[] = [];

    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    for (const k of ['company', 'position', 'website'] as const) {
      if (dto[k] !== undefined) data[k] = dto[k] || null;
    }
    if (dto.email !== undefined) {
      data.email = dto.email || null;
      data.emailNormalized = normalizeEmail(dto.email);
    }
    if (dto.phone !== undefined) {
      data.phone = dto.phone || null;
      data.phoneNormalized = normalizePhone(dto.phone);
    }
    const fieldChanges = Object.keys(data);
    if (fieldChanges.length) {
      activities.push({ type: 'UPDATED', actorUserId: user.id, meta: { fields: fieldChanges } });
    }
    if (dto.status && dto.status !== before.status) {
      data.status = dto.status;
      activities.push({ type: 'STATUS_CHANGED', actorUserId: user.id, meta: { from: before.status, to: dto.status } });
    }
    if (dto.tags && dto.tags.join() !== before.tags.join()) {
      data.tags = dto.tags;
      activities.push({ type: 'TAGS_CHANGED', actorUserId: user.id, meta: { from: before.tags, to: dto.tags } });
    }
    if (dto.followUpAt !== undefined) {
      const prev = before.followUpAt?.toISOString() ?? null;
      const next = dto.followUpAt?.toISOString() ?? null;
      if (prev !== next) {
        data.followUpAt = dto.followUpAt;
        // a new date gets its own reminder
        data.followUpRemindedAt = null;
        activities.push({ type: 'FOLLOW_UP_SET', actorUserId: user.id, meta: { from: prev, to: next } });
      }
    }
    if (activities.length) data.activities = { createMany: { data: activities } };
    await this.prisma.contact.update({ where: { id }, data });
    return this.get(user, id);
  }

  async addNote(user: AuthUser, id: string, body: string) {
    await this.access.requireContact(user, id);
    return this.prisma.contactActivity.create({
      data: { contactId: id, actorUserId: user.id, type: 'NOTE', body },
      include: { actor: { select: { id: true, name: true, email: true } } },
    });
  }

  async remove(user: AuthUser, id: string, ip?: string) {
    const c = await this.access.requireContact(user, id);
    await this.prisma.contact.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: c.organizationId,
      action: 'contact.delete',
      entityType: 'contact',
      entityId: id,
      ip,
    });
    return { ok: true };
  }

  async exportRows(user: AuthUser, q: ContactQuery) {
    const where = await this.buildWhere(user, q);
    if (!q.status) delete where.status; // exports include archived unless filtered
    return this.prisma.contact.findMany({
      where,
      orderBy: this.orderBy(q.sort),
      take: 10_000,
      include: { owner: { select: { email: true, name: true } } },
    });
  }
}

function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ContactQuery) {
    return this.contacts.list(user, q);
  }

  @Get('export')
  async export(
    @CurrentUser() user: AuthUser,
    @Query() q: ContactQuery & { format?: string },
    @Req() req: AppRequest,
    @Res() res: Response,
  ) {
    const rows = await this.contacts.exportRows(user, q);
    const format = req.query.format === 'vcf' ? 'vcf' : 'csv';
    await this.audit.log({
      actorUserId: user.id,
      organizationId: q.scope === 'org' ? q.organizationId : null,
      action: 'contacts.export',
      entityType: 'contact',
      meta: { format, count: rows.length, scope: q.scope ?? 'mine' },
      ip: clientIp(req),
    });
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'vcf') {
      res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="contacts-${stamp}.vcf"`);
      res.send(
        rows
          .map((c) =>
            toVCard({ fullName: c.fullName, org: c.company, title: c.position, phone: c.phone, email: c.email, url: c.website }),
          )
          .join(''),
      );
      return;
    }
    const csv = toCsv(
      ['Name', 'Company', 'Position', 'Email', 'Phone', 'Website', 'Source', 'Status', 'Tags', 'Follow-up', 'Owner', 'Created'],
      rows.map((c) => [
        c.fullName, c.company, c.position, c.email, c.phone, c.website, c.source, c.status, c.tags,
        c.followUpAt, c.owner.name ?? c.owner.email, c.createdAt,
      ]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="contacts-${stamp}.csv"`);
    res.send(csv);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateContactDto) {
    return this.contacts.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.contacts.get(user, id);
  }

  @Get(':id/vcf')
  async vcf(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const c = await this.contacts.get(user, id);
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="contact.vcf"`);
    res.send(toVCard({ fullName: c.fullName, org: c.company, title: c.position, phone: c.phone, email: c.email, url: c.website }));
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateContactDto) {
    return this.contacts.update(user, id, dto);
  }

  @Post(':id/activities')
  addNote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: NoteDto) {
    return this.contacts.addNote(user, id, dto.body);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.contacts.remove(user, id, clientIp(req));
  }
}

@Module({ controllers: [ContactsController], providers: [ContactsService], exports: [ContactsService] })
export class ContactsModule {}
