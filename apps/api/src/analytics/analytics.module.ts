import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsString } from 'class-validator';
import { AccessService } from '../common/access.js';
import { type AuthUser, CurrentUser } from '../common/auth.js';
import { EventType, Prisma, TrafficSource } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface RecordEvent {
  type: EventType;
  source: TrafficSource;
  profileId?: string | null;
  cardId?: string | null;
  organizationId?: string | null;
  visitorHash?: string | null;
  meta?: Prisma.InputJsonValue;
}

class RangeQuery {
  @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @IsOptional() @Type(() => Date) @IsDate() to?: Date;
  @IsOptional() @IsString() profileId?: string;
}

class TeamQuery extends RangeQuery {
  @IsString() organizationId: string;
}

/**
 * Metric definitions (keep in sync with docs/ANALYTICS.md):
 * - nfcOpens / qrOpens: CARD_OPEN events by source — the server saw a request on the card URL.
 *   This does not prove a physical tap: URLs can be copied and shared.
 * - profileViews: PROFILE_VIEW beacons from the rendered public page (any source).
 * - uniqueVisitors: distinct daily-rotating visitor hashes among PROFILE_VIEW events.
 * - contactSaves: vCard downloads. exchanges: completed two-way contact exchanges.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  record(e: RecordEvent, tx: Prisma.TransactionClient = this.prisma) {
    return tx.analyticsEvent.create({ data: e });
  }

  private range(q: RangeQuery) {
    const to = q.to ?? new Date();
    const from = q.from ?? new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
    from.setHours(0, 0, 0, 0);
    return { from, to };
  }

  async summarize(where: Prisma.AnalyticsEventWhereInput, from: Date, to: Date) {
    const base = { ...where, createdAt: { gte: from, lte: to } };
    const [byType, ctaRows, uniqueRows, daily] = await Promise.all([
      this.prisma.analyticsEvent.groupBy({ by: ['type', 'source'], where: base, _count: { _all: true } }),
      this.prisma.analyticsEvent.findMany({ where: { ...base, type: 'CTA_CLICK' }, select: { meta: true } }),
      this.prisma.analyticsEvent.findMany({
        where: { ...base, type: 'PROFILE_VIEW', visitorHash: { not: null } },
        select: { visitorHash: true },
        distinct: ['visitorHash'],
      }),
      this.prisma.analyticsEvent.findMany({
        where: { ...base, type: { in: ['PROFILE_VIEW', 'CARD_OPEN', 'EXCHANGE_COMPLETED'] } },
        select: { type: true, createdAt: true },
      }),
    ]);

    const count = (type: EventType, source?: TrafficSource) =>
      byType.filter((r) => r.type === type && (!source || r.source === source)).reduce((s, r) => s + r._count._all, 0);

    const ctas: Record<string, number> = {};
    for (const r of ctaRows) {
      const kind = (r.meta as { cta?: string } | null)?.cta ?? 'OTHER';
      ctas[kind] = (ctas[kind] ?? 0) + 1;
    }

    const series = new Map<string, { date: string; views: number; opens: number; exchanges: number }>();
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      const key = d.toISOString().slice(0, 10);
      series.set(key, { date: key, views: 0, opens: 0, exchanges: 0 });
    }
    for (const e of daily) {
      const s = series.get(e.createdAt.toISOString().slice(0, 10));
      if (!s) continue;
      if (e.type === 'PROFILE_VIEW') s.views++;
      else if (e.type === 'CARD_OPEN') s.opens++;
      else s.exchanges++;
    }

    const profileViews = count('PROFILE_VIEW');
    const exchanges = count('EXCHANGE_COMPLETED');
    return {
      range: { from, to },
      totals: {
        nfcOpens: count('CARD_OPEN', 'NFC'),
        qrOpens: count('CARD_OPEN', 'QR'),
        profileViews,
        uniqueVisitors: uniqueRows.length,
        contactSaves: count('CONTACT_SAVE'),
        exchangeStarts: count('EXCHANGE_STARTED'),
        exchanges,
        ctaClicks: count('CTA_CLICK'),
        shares: count('PROFILE_SHARE'),
        exchangeRate: profileViews ? exchanges / profileViews : 0,
      },
      viewsBySource: {
        NFC: count('PROFILE_VIEW', 'NFC'),
        QR: count('PROFILE_VIEW', 'QR'),
        LINK: count('PROFILE_VIEW', 'LINK'),
        DIRECT: count('PROFILE_VIEW', 'DIRECT'),
      },
      ctas,
      series: [...series.values()],
    };
  }

  async overview(user: AuthUser, q: RangeQuery) {
    const { from, to } = this.range(q);
    let profileIds: string[];
    if (q.profileId) {
      await this.access.requireProfileWrite(user, q.profileId);
      profileIds = [q.profileId];
    } else {
      profileIds = (await this.prisma.profile.findMany({ where: { userId: user.id }, select: { id: true } })).map((p) => p.id);
    }
    return this.summarize({ profileId: { in: profileIds } }, from, to);
  }

  async team(user: AuthUser, q: TeamQuery) {
    await this.access.requireMember(user, q.organizationId, 'ADMIN');
    const { from, to } = this.range(q);
    const summary = await this.summarize({ organizationId: q.organizationId }, from, to);

    const [members, perProfile, contactsPerOwner, activeCards] = await Promise.all([
      this.prisma.membership.findMany({
        where: { organizationId: q.organizationId, status: 'ACTIVE' },
        include: {
          user: {
            select: {
              id: true, name: true, email: true,
              profiles: { where: { organizationId: q.organizationId }, select: { id: true, slug: true, displayName: true } },
            },
          },
        },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['profileId', 'type'],
        where: { organizationId: q.organizationId, createdAt: { gte: from, lte: to } },
        _count: { _all: true },
      }),
      this.prisma.contact.groupBy({
        by: ['ownerUserId'],
        where: { organizationId: q.organizationId, deletedAt: null, createdAt: { gte: from, lte: to } },
        _count: { _all: true },
      }),
      this.prisma.card.count({ where: { organizationId: q.organizationId, status: 'ACTIVE' } }),
    ]);

    const stat = (profileId: string | undefined, type: EventType) =>
      perProfile.find((r) => r.profileId === profileId && r.type === type)?._count._all ?? 0;

    const memberStats = members.map((m) => {
      const profile = m.user.profiles[0];
      const views = stat(profile?.id, 'PROFILE_VIEW');
      const exchanges = stat(profile?.id, 'EXCHANGE_COMPLETED');
      return {
        userId: m.user.id,
        name: m.user.name ?? m.user.email,
        email: m.user.email,
        role: m.role,
        profile: profile ?? null,
        cardOpens: stat(profile?.id, 'CARD_OPEN'),
        views,
        exchanges,
        ctaClicks: stat(profile?.id, 'CTA_CLICK'),
        contacts: contactsPerOwner.find((c) => c.ownerUserId === m.user.id)?._count._all ?? 0,
        exchangeRate: views ? exchanges / views : 0,
      };
    });
    return { ...summary, activeCards, members: memberStats.sort((a, b) => b.views - a.views) };
  }
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  overview(@CurrentUser() user: AuthUser, @Query() q: RangeQuery) {
    return this.analytics.overview(user, q);
  }

  @Get('team')
  team(@CurrentUser() user: AuthUser, @Query() q: TeamQuery) {
    return this.analytics.team(user, q);
  }
}

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService], exports: [AnalyticsService] })
export class AnalyticsModule {}
