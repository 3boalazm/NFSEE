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
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { Response } from 'express';
import { AnalyticsModule, AnalyticsService } from '../analytics/analytics.module.js';
import { type AppRequest, clientIp, Public, visitorId } from '../common/auth.js';
import { ipHash, visitorHash } from '../common/crypto.js';
import { toVCard } from '../common/formats.js';
import { normalizeEmail, normalizePhone } from '../common/normalize.js';
import { config } from '../config.js';
import { ContactsModule, ContactsService } from '../contacts/contacts.module.js';
import { PrivacyRequestType, Prisma, TrafficSource } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.module.js';
import { newContactEmail } from '../mail/templates.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicProfile } from '../profiles/profile.view.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const CONSENT_TEXT = {
  en: 'I agree to share the contact details above with this profile owner so they can get in touch with me. This is not consent to marketing.',
  ar: 'أوافق على مشاركة بيانات التواصل أعلاه مع صاحب هذا البروفايل ليتمكن من التواصل معي. هذه ليست موافقة على الرسائل التسويقية.',
};

function parseSource(s?: string): TrafficSource {
  const v = s?.toLowerCase();
  if (v === 'nfc') return 'NFC';
  if (v === 'qr' || v === 'q') return 'QR';
  if (v === 'link') return 'LINK';
  return 'DIRECT';
}

class SourceQuery {
  @IsOptional() @IsString() @MaxLength(10)
  s?: string;
}

class EventDto {
  @IsIn(['PROFILE_VIEW', 'CTA_CLICK', 'PROFILE_SHARE', 'EXCHANGE_STARTED'])
  type: 'PROFILE_VIEW' | 'CTA_CLICK' | 'PROFILE_SHARE' | 'EXCHANGE_STARTED';

  @IsString() @MaxLength(60)
  slug: string;

  @IsOptional() @IsString() @MaxLength(10)
  source?: string;

  @IsOptional() @IsObject()
  meta?: { cta?: string; linkId?: string };
}

class ExchangeDto {
  @IsString() @MaxLength(60)
  slug: string;

  @IsOptional() @IsString() @MaxLength(10)
  source?: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120)
  fullName: string;

  @Transform(trim) @IsOptional() @ValidateIf((_, v) => v !== '') @IsEmail() @MaxLength(160)
  email?: string;

  @Transform(trim) @IsOptional() @IsString() @MaxLength(30)
  phone?: string;

  @Transform(trim) @IsOptional() @IsString() @MaxLength(120)
  company?: string;

  @Transform(trim) @IsOptional() @IsString() @MaxLength(120)
  position?: string;

  @IsBoolean() @Equals(true, { message: 'Consent is required to share your details' })
  consent: boolean;

  @IsOptional() @IsIn(['en', 'ar'])
  locale?: 'en' | 'ar';

  /** Honeypot — real visitors never fill this. */
  @IsOptional() @IsString()
  website?: string;
}

class PrivacyRequestDto {
  @IsEnum(PrivacyRequestType)
  type: PrivacyRequestType;

  @IsEmail()
  email: string;

  @IsOptional() @IsString() @MaxLength(2000)
  message?: string;
}

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
    private readonly contacts: ContactsService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) {}

  /** A profile is public only if published and its owner (and organization) are active. */
  async findPublicProfile(slug: string) {
    const p = await this.prisma.profile.findUnique({
      where: { slug },
      include: { links: true, organization: true, user: { select: { status: true, email: true, locale: true } } },
    });
    if (!p || p.status !== 'PUBLISHED' || p.user.status !== 'ACTIVE') return null;
    if (p.organization && p.organization.status !== 'ACTIVE') return null;
    return p;
  }

  /** NFC / QR entry point. Never redirects to a profile for a suspended or retired card. */
  async resolveCard(token: string, source: TrafficSource, vid?: string) {
    if (!/^[A-Za-z0-9]{6,32}$/.test(token)) return { status: 'NOT_FOUND' as const };
    const card = await this.prisma.card.findUnique({ where: { token }, include: { activeProfile: true } });
    if (!card) return { status: 'NOT_FOUND' as const };
    if (card.status === 'SUSPENDED' || card.status === 'RETIRED') return { status: 'INACTIVE' as const };
    if (card.status !== 'ACTIVE' || !card.activeProfile) return { status: 'NOT_ACTIVATED' as const };

    const profile = await this.findPublicProfile(card.activeProfile.slug);
    if (!profile) return { status: 'PROFILE_UNAVAILABLE' as const };

    await this.analytics.record({
      type: 'CARD_OPEN',
      source,
      profileId: profile.id,
      cardId: card.id,
      organizationId: profile.organizationId,
      visitorHash: visitorHash(vid),
    });
    return { status: 'OK' as const, slug: profile.slug };
  }

  async recordEvent(dto: EventDto, vid?: string) {
    const profile = await this.findPublicProfile(dto.slug);
    if (!profile) return { ok: false };
    const meta: Prisma.InputJsonValue | undefined =
      dto.type === 'CTA_CLICK'
        ? { cta: String(dto.meta?.cta ?? 'OTHER').slice(0, 20), linkId: dto.meta?.linkId?.slice(0, 40) ?? null }
        : undefined;
    await this.analytics.record({
      type: dto.type,
      source: parseSource(dto.source),
      profileId: profile.id,
      organizationId: profile.organizationId,
      visitorHash: visitorHash(vid),
      meta,
    });
    return { ok: true };
  }

  /** Card attribution without putting the card token in shareable profile URLs. */
  private async recentCardFor(profileId: string, vHash: string | null) {
    if (!vHash) return null;
    const open = await this.prisma.analyticsEvent.findFirst({
      where: {
        type: 'CARD_OPEN',
        profileId,
        visitorHash: vHash,
        createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    return open?.cardId ?? null;
  }

  async exchange(dto: ExchangeDto, meta: { vid?: string; ip?: string; userAgent?: string }) {
    if (dto.website) return { ok: true }; // honeypot: pretend success, store nothing
    if (!normalizeEmail(dto.email) && !normalizePhone(dto.phone)) {
      throw new BadRequestException('Please add an email or a phone number');
    }
    const profile = await this.findPublicProfile(dto.slug);
    if (!profile || !profile.exchangeEnabled) throw new NotFoundException('Profile not available');

    const source = parseSource(dto.source);
    const vHash = visitorHash(meta.vid);
    const cardId = await this.recentCardFor(profile.id, vHash);
    const org = profile.organization;
    const locale = dto.locale ?? profile.locale;

    const result = await this.prisma.$transaction(async (tx) => {
      const consent = await tx.consent.create({
        data: {
          profileId: profile.id,
          subjectEmail: normalizeEmail(dto.email),
          subjectPhone: normalizePhone(dto.phone),
          purpose: 'CONTACT_SHARE',
          policyVersion: config.consentPolicyVersion,
          text: CONSENT_TEXT[locale],
        },
      });
      const { contact, merged } = await this.contacts.captureFromExchange(tx, {
        profileId: profile.id,
        ownerUserId: profile.userId,
        organizationId: org?.contactOwnership === 'ORGANIZATION' ? org.id : null,
        source,
        fullName: dto.fullName,
        email: dto.email || null,
        phone: dto.phone || null,
        company: dto.company || null,
        position: dto.position || null,
      });
      await tx.contactExchange.create({
        data: {
          profileId: profile.id,
          cardId,
          contactId: contact.id,
          consentId: consent.id,
          source,
          merged,
          payload: {
            fullName: dto.fullName,
            email: dto.email ?? null,
            phone: dto.phone ?? null,
            company: dto.company ?? null,
            position: dto.position ?? null,
          },
          ipHash: ipHash(meta.ip),
          userAgent: meta.userAgent?.slice(0, 300),
        },
      });
      await this.analytics.record(
        {
          type: 'EXCHANGE_COMPLETED',
          source,
          profileId: profile.id,
          cardId,
          organizationId: profile.organizationId,
          visitorHash: vHash,
        },
        tx,
      );
      await this.notifications.notify(
        {
          userId: profile.userId,
          type: 'contact.exchange',
          title: merged ? `${dto.fullName} shared their details again` : `New contact: ${dto.fullName}`,
          body: [dto.position, dto.company].filter(Boolean).join(' · ') || undefined,
          link: `/dashboard/contacts/${contact.id}`,
        },
        tx,
      );
      return { merged, contactId: contact.id };
    });

    // After commit, never blocks or fails the visitor's request.
    this.mail.sendInBackground({
      to: profile.user.email,
      tag: 'new-contact',
      ...newContactEmail(profile.user.locale, {
        contactName: dto.fullName,
        detail: [dto.position, dto.company].filter(Boolean).join(' · ') || null,
        contactUrl: `${config.publicWebUrl}/dashboard/contacts/${result.contactId}`,
        merged: result.merged,
      }),
    });

    return { ok: true, merged: result.merged, ownerName: profile.displayName };
  }

  async vcf(slug: string, source: TrafficSource, vid?: string) {
    const p = await this.findPublicProfile(slug);
    if (!p) throw new NotFoundException();
    const view = toPublicProfile(p);
    await this.analytics.record({
      type: 'CONTACT_SAVE',
      source,
      profileId: p.id,
      organizationId: p.organizationId,
      visitorHash: visitorHash(vid),
    });
    const social = view.links
      .filter((l) => !['WHATSAPP', 'CALL', 'EMAIL'].includes(l.kind) && /^https?:/.test(l.url))
      .map((l) => l.url);
    const photo = view.avatarUrl?.startsWith('/') ? `${config.publicWebUrl}${view.avatarUrl}` : view.avatarUrl;
    return {
      filename: `${p.slug}.vcf`,
      body: toVCard({
        fullName: view.displayName,
        org: view.company,
        title: view.jobTitle,
        phone: view.phone,
        email: view.email,
        url: `${config.publicWebUrl}/p/${p.slug}`,
        address: view.address,
        photoUrl: photo,
        socialUrls: [view.website, ...social].filter((x): x is string => !!x),
        note: view.bio,
      }),
    };
  }
}

@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly svc: PublicService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('cards/:token/resolve')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  resolve(@Param('token') token: string, @Query() q: SourceQuery, @Req() req: AppRequest) {
    return this.svc.resolveCard(token, q.s === 'qr' || q.s === 'q' ? 'QR' : 'NFC', visitorId(req));
  }

  @Get('profiles/:slug')
  async profile(@Param('slug') slug: string) {
    const p = await this.svc.findPublicProfile(slug);
    if (!p) throw new NotFoundException('Profile not found');
    return toPublicProfile(p);
  }

  @Get('profiles/:slug/vcf')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async vcf(@Param('slug') slug: string, @Query() q: SourceQuery, @Req() req: AppRequest, @Res() res: Response) {
    const { filename, body } = await this.svc.vcf(slug, parseSource(q.s), visitorId(req));
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(body);
  }

  @Get('consent-text')
  consentText() {
    return { version: config.consentPolicyVersion, text: CONSENT_TEXT };
  }

  @Post('events')
  @HttpCode(202)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  event(@Body() dto: EventDto, @Req() req: AppRequest) {
    return this.svc.recordEvent(dto, visitorId(req));
  }

  @Post('contact-exchanges')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  exchange(@Body() dto: ExchangeDto, @Req() req: AppRequest) {
    return this.svc.exchange(dto, { vid: visitorId(req), ip: clientIp(req), userAgent: req.headers['user-agent'] });
  }

  @Post('privacy-requests')
  @HttpCode(201)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async privacyRequest(@Body() dto: PrivacyRequestDto) {
    await this.prisma.privacyRequest.create({
      data: { type: dto.type, email: normalizeEmail(dto.email)!, message: dto.message },
    });
    return { ok: true };
  }
}

@Module({
  imports: [AnalyticsModule, ContactsModule],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
