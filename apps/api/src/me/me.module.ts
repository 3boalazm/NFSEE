import { Body, Controller, Get, Module, Patch } from '@nestjs/common';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { type AuthUser, CurrentUser } from '../common/auth.js';
import { Locale } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

class UpdateMeDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80)
  name?: string;

  @IsOptional() @IsEnum(Locale)
  locale?: Locale;

  @IsOptional() @IsBoolean()
  emailNewContacts?: boolean;

  @IsOptional() @IsBoolean()
  emailFollowUps?: boolean;
}

@Controller('me')
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.id },
      select: {
        id: true, email: true, name: true, locale: true, isPlatformAdmin: true, createdAt: true,
        emailNewContacts: true, emailFollowUps: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: { id: true, role: true, organization: { select: { id: true, name: true, slug: true, logoUrl: true, brandColor: true } } },
        },
        profiles: { select: { id: true, slug: true, displayName: true, status: true, organizationId: true, avatarUrl: true } },
      },
    });
    const unread = await this.prisma.notification.count({ where: { userId: auth.id, readAt: null } });
    return { ...user, unreadNotifications: unread };
  }

  @Patch()
  update(@CurrentUser() auth: AuthUser, @Body() dto: UpdateMeDto) {
    return this.prisma.user.update({
      where: { id: auth.id },
      data: dto,
      select: { id: true, email: true, name: true, locale: true, emailNewContacts: true, emailFollowUps: true },
    });
  }

  /** Everything the dashboard home needs in one round trip. */
  @Get('overview')
  async overview(@CurrentUser() auth: AuthUser) {
    const now = new Date();
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const profileIds = (await this.prisma.profile.findMany({ where: { userId: auth.id }, select: { id: true } })).map((p) => p.id);
    const mine = { ownerUserId: auth.id, deletedAt: null };

    const [cards, contactsTotal, newThisWeek, followUpsDue, recent, events] = await Promise.all([
      this.prisma.card.groupBy({ by: ['status'], where: { ownerUserId: auth.id }, _count: { _all: true } }),
      this.prisma.contact.count({ where: mine }),
      this.prisma.contact.count({ where: { ...mine, createdAt: { gte: weekAgo } } }),
      this.prisma.contact.findMany({
        where: { ...mine, followUpAt: { lte: endOfToday }, status: { not: 'ARCHIVED' } },
        orderBy: { followUpAt: 'asc' },
        take: 8,
        select: { id: true, fullName: true, company: true, followUpAt: true, status: true },
      }),
      this.prisma.contact.findMany({
        where: mine,
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, fullName: true, company: true, position: true, source: true, status: true, createdAt: true },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['type'],
        where: { profileId: { in: profileIds }, createdAt: { gte: monthAgo } },
        _count: { _all: true },
      }),
    ]);
    const ev = (t: string) => events.find((e) => e.type === t)?._count._all ?? 0;
    const withNextAction = await this.prisma.contact.count({
      where: { ...mine, OR: [{ followUpAt: { not: null } }, { status: { not: 'NEW' } }] },
    });
    return {
      cards: Object.fromEntries(cards.map((c) => [c.status, c._count._all])),
      contacts: { total: contactsTotal, newThisWeek, withNextAction },
      last30: {
        cardOpens: ev('CARD_OPEN'),
        profileViews: ev('PROFILE_VIEW'),
        exchanges: ev('EXCHANGE_COMPLETED'),
        contactSaves: ev('CONTACT_SAVE'),
        ctaClicks: ev('CTA_CLICK'),
      },
      followUpsDue,
      recentContacts: recent,
    };
  }
}

@Module({ controllers: [MeController] })
export class MeModule {}
