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
  Req,
} from '@nestjs/common';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser, PlatformAdmin, Public } from '../common/auth.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { normalizeEmail, normalizePhone } from '../common/normalize.js';
import { Throttle } from '../common/throttle.js';
import { daysAgo } from '../common/time.js';
import { config } from '../config.js';
import { Prisma, PrivacyRequestType } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.module.js';
import { privacyDoneEmail, privacyVerifyEmail } from '../mail/templates-ops.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

class PrivacyRequestDto {
  @IsEnum(PrivacyRequestType)
  type: PrivacyRequestType;

  @IsEmail() @MaxLength(200)
  email: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  message?: string;

  @IsOptional() @IsIn(['en', 'ar'])
  locale?: 'en' | 'ar';
}

class VerifyDto {
  @IsString() @MinLength(20) @MaxLength(100)
  token: string;
}

class FulfilDto {
  @IsOptional() @IsString() @MaxLength(1000)
  note?: string;
}

class RejectDto {
  @IsString() @MinLength(3) @MaxLength(1000)
  note: string;
}

@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Anyone can file a request, but nothing happens until the requester clicks the link sent to
   * that email. Otherwise anyone could erase someone else's records from users' CRMs.
   */
  async create(dto: PrivacyRequestDto) {
    const token = randomToken(24);
    const email = normalizeEmail(dto.email)!;
    const req = await this.prisma.privacyRequest.create({
      data: {
        type: dto.type,
        email,
        phone: normalizePhone(dto.phone),
        message: dto.message,
        verifyTokenHash: sha256(token),
      },
    });
    const verifyUrl = `${config.publicWebUrl}/privacy/verify?token=${encodeURIComponent(token)}`;
    this.mail.sendInBackground({
      to: email,
      tag: 'privacy-verify',
      idempotencyKey: `privacy-verify-${req.id}`,
      ...privacyVerifyEmail(dto.locale ?? 'en', { verifyUrl, type: dto.type }),
    });
    return { ok: true, ...(config.isProd ? {} : { devVerifyUrl: verifyUrl }) };
  }

  async verify(token: string) {
    const req = await this.prisma.privacyRequest.findUnique({ where: { verifyTokenHash: sha256(token) } });
    if (!req || req.createdAt < daysAgo(config.privacyVerifyTtlDays)) {
      throw new BadRequestException('This link is invalid or has expired. Please submit the request again.');
    }
    await this.prisma.privacyRequest.update({ where: { id: req.id }, data: { verifiedAt: new Date(), verifyTokenHash: null } });
    await this.notifications.alertAdmins({
      type: 'privacy.request',
      subject: `Verified privacy request (${req.type === 'DELETE' ? 'deletion' : 'correction'})`,
      lines: [`Type: ${req.type}`, 'Review and complete it within 30 days.'],
      link: '/admin/privacy',
      cta: 'Open privacy requests',
      idempotencyKey: `privacy-verified-${req.id}`,
    });
    return { ok: true, type: req.type };
  }

  private matchWhere(req: { email: string; phone: string | null }): Prisma.ContactWhereInput {
    const or: Prisma.ContactWhereInput[] = [{ emailNormalized: req.email }];
    if (req.phone) or.push({ phoneNormalized: req.phone });
    return { OR: or };
  }

  private consentWhere(req: { email: string; phone: string | null }): Prisma.ConsentWhereInput {
    const or: Prisma.ConsentWhereInput[] = [{ subjectEmail: req.email }];
    if (req.phone) or.push({ subjectPhone: req.phone });
    return { OR: or };
  }

  list() {
    return this.prisma.privacyRequest.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      select: {
        id: true, type: true, email: true, phone: true, message: true, status: true,
        verifiedAt: true, resolution: true, resolvedAt: true, createdAt: true,
      },
    });
  }

  private async load(id: string) {
    const req = await this.prisma.privacyRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException();
    return req;
  }

  /** What fulfilment would touch, so the admin can review before acting. */
  async preview(id: string) {
    const req = await this.load(id);
    const contacts = await this.prisma.contact.findMany({
      where: this.matchWhere(req),
      select: {
        id: true, fullName: true, email: true, phone: true, company: true, createdAt: true, deletedAt: true,
        owner: { select: { email: true } },
        organization: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const consents = await this.prisma.consent.count({ where: this.consentWhere(req) });
    const exchanges = await this.prisma.contactExchange.count({
      where: { OR: [{ contactId: { in: contacts.map((c) => c.id) } }, { consent: this.consentWhere(req) }] },
    });
    const { verifyTokenHash: _hash, ...request } = req;
    return { request, contacts, consents, exchanges };
  }

  async fulfil(admin: AuthUser, id: string, note: string | undefined, ip?: string) {
    const req = await this.load(id);
    if (req.status !== 'OPEN') throw new BadRequestException('Request is already closed');
    if (!req.verifiedAt) throw new BadRequestException('The requester has not confirmed their email yet');

    const contacts = await this.prisma.contact.findMany({
      where: this.matchWhere(req),
      select: { id: true, fullName: true, ownerUserId: true },
    });
    const ids = contacts.map((c) => c.id);
    const owners = [...new Set(contacts.map((c) => c.ownerUserId))];

    let resolution: Prisma.InputJsonValue;
    if (req.type === 'DELETE') {
      const counts = await this.prisma.$transaction(async (tx) => {
        // Exchange records keep only the fact that an exchange happened.
        const exchanges = await tx.contactExchange.updateMany({
          where: { OR: [{ contactId: { in: ids } }, { consent: this.consentWhere(req) }] },
          data: { payload: { redacted: true, privacyRequestId: req.id }, ipHash: null, userAgent: null },
        });
        // Consent proof stays (text, version, time) without the person's identifiers.
        const consents = await tx.consent.updateMany({
          where: this.consentWhere(req),
          data: { subjectEmail: null, subjectPhone: null, withdrawnAt: new Date() },
        });
        const removed = await tx.contact.deleteMany({ where: { id: { in: ids } } });
        for (const userId of owners) {
          await this.notifications.notify(
            {
              userId,
              type: 'privacy.deleted',
              title: 'A contact was removed at their request',
              body: 'Someone asked NFSEE to delete their data under privacy rules, so their contact record was removed from your list.',
            },
            tx,
          );
        }
        return { contacts: removed.count, exchanges: exchanges.count, consents: consents.count };
      });
      resolution = { ...counts, owners: owners.length, note: note ?? null };
    } else {
      for (const userId of owners) {
        const mine = contacts.filter((c) => c.ownerUserId === userId);
        await this.notifications.notify({
          userId,
          type: 'privacy.correction',
          title: `Correction requested: ${mine[0]!.fullName}`,
          body: req.message ? req.message.slice(0, 500) : 'This contact asked you to correct the details you hold about them.',
          link: mine.length === 1 ? `/dashboard/contacts/${mine[0]!.id}` : '/dashboard/contacts',
        });
      }
      resolution = { contacts: ids.length, owners: owners.length, note: note ?? null };
    }

    const updated = await this.prisma.privacyRequest.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedById: admin.id, resolution },
    });
    await this.audit.log({
      actorUserId: admin.id,
      action: `privacy.${req.type === 'DELETE' ? 'delete' : 'correct'}.fulfil`,
      entityType: 'privacy_request',
      entityId: id,
      meta: resolution,
      ip,
    });
    this.mail.sendInBackground({
      to: req.email,
      tag: 'privacy-done',
      idempotencyKey: `privacy-done-${req.id}`,
      ...privacyDoneEmail('en', { type: req.type, removed: ids.length }),
    });
    return updated;
  }

  async reject(admin: AuthUser, id: string, note: string, ip?: string) {
    const req = await this.load(id);
    if (req.status !== 'OPEN') throw new BadRequestException('Request is already closed');
    const updated = await this.prisma.privacyRequest.update({
      where: { id },
      data: { status: 'REJECTED', resolvedAt: new Date(), resolvedById: admin.id, resolution: { note } },
    });
    await this.audit.log({ actorUserId: admin.id, action: 'privacy.reject', entityType: 'privacy_request', entityId: id, meta: { note }, ip });
    return updated;
  }
}

@Controller()
export class PrivacyController {
  constructor(private readonly svc: PrivacyService) {}

  @Public()
  @Post('public/privacy-requests')
  @HttpCode(201)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  create(@Body() dto: PrivacyRequestDto) {
    return this.svc.create(dto);
  }

  @Public()
  @Post('public/privacy-requests/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verify(@Body() dto: VerifyDto) {
    return this.svc.verify(dto.token);
  }

  @PlatformAdmin()
  @Get('admin/privacy-requests')
  list() {
    return this.svc.list();
  }

  @PlatformAdmin()
  @Get('admin/privacy-requests/:id/preview')
  preview(@Param('id') id: string) {
    return this.svc.preview(id);
  }

  @PlatformAdmin()
  @Post('admin/privacy-requests/:id/fulfil')
  @HttpCode(200)
  fulfil(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: FulfilDto, @Req() req: AppRequest) {
    return this.svc.fulfil(user, id, dto.note, clientIp(req));
  }

  @PlatformAdmin()
  @Post('admin/privacy-requests/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RejectDto, @Req() req: AppRequest) {
    return this.svc.reject(user, id, dto.note, clientIp(req));
  }

  /** Kept for the existing admin UI: reopen is not allowed once closed. */
  @PlatformAdmin()
  @Patch('admin/privacy-requests/:id')
  legacyStatus() {
    throw new BadRequestException('Use /fulfil or /reject');
  }
}

@Module({ controllers: [PrivacyController], providers: [PrivacyService] })
export class PrivacyModule {}
