import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Logger,
  Module,
  Param,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { type AuthUser, CurrentUser, PlatformAdmin, Public } from '../common/auth.js';
import { AuditService } from '../common/audit.service.js';
import { safeEqual } from '../common/crypto.js';
import { dayKeyIn, daysAgo, endOfDayIn } from '../common/time.js';
import { config } from '../config.js';
import { MailService } from '../mail/mail.module.js';
import { followUpDigestEmail } from '../mail/templates-ops.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DIGEST_ITEMS = 10;

@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * One digest per user for contacts whose follow-up date is today or earlier and that
   * haven't been reminded for that date yet. Changing followUpAt clears followUpRemindedAt,
   * so a new date gets its own reminder.
   */
  async followUpReminders(now = new Date()) {
    const due = await this.prisma.contact.findMany({
      where: {
        deletedAt: null,
        status: { not: 'ARCHIVED' },
        followUpAt: { lte: endOfDayIn(config.timeZone, now) },
        followUpRemindedAt: null,
        owner: { status: 'ACTIVE' },
      },
      orderBy: { followUpAt: 'asc' },
      select: {
        id: true,
        fullName: true,
        company: true,
        position: true,
        followUpAt: true,
        owner: { select: { id: true, email: true, locale: true, emailFollowUps: true } },
      },
      take: 5000,
    });

    const byOwner = new Map<string, typeof due>();
    for (const c of due) byOwner.set(c.owner.id, [...(byOwner.get(c.owner.id) ?? []), c]);

    const day = dayKeyIn(config.timeZone, now);
    let emails = 0;
    for (const [userId, contacts] of byOwner) {
      const owner = contacts[0]!.owner;
      const ar = owner.locale === 'ar';
      const n = contacts.length;
      await this.prisma.$transaction([
        this.prisma.notification.create({
          data: {
            userId,
            type: 'contact.follow_up',
            title: n === 1 ? (ar ? `متابعة النهارده: ${contacts[0]!.fullName}` : `Follow up today: ${contacts[0]!.fullName}`) : ar ? `عندك ${n} متابعات النهارده` : `${n} follow-ups due today`,
            link: n === 1 ? `/dashboard/contacts/${contacts[0]!.id}` : '/dashboard/contacts?followUp=due',
          },
        }),
        this.prisma.contact.updateMany({ where: { id: { in: contacts.map((c) => c.id) } }, data: { followUpRemindedAt: now } }),
      ]);
      if (owner.emailFollowUps) {
        emails++;
        this.mail.sendInBackground({
          to: owner.email,
          tag: 'follow-up',
          idempotencyKey: `followups-${userId}-${day}`,
          ...followUpDigestEmail(owner.locale, {
            items: contacts.slice(0, DIGEST_ITEMS).map((c) => ({
              name: c.fullName,
              detail: [c.position, c.company].filter(Boolean).join(' · ') || null,
              dueAt: c.followUpAt!,
            })),
            total: n,
            listUrl: `${config.publicWebUrl}/dashboard/contacts?followUp=due`,
            settingsUrl: `${config.publicWebUrl}/dashboard/settings`,
            timeZone: config.timeZone,
          }),
        });
      }
    }
    return { contacts: due.length, users: byOwner.size, emails };
  }

  /** Deletes or anonymizes data past its retention period (see docs/ARCHITECTURE.md §3). */
  async retention(now = new Date()) {
    const r = config.retention;
    const [events, ipHashes, contacts, notifications, privacy, sessions, otps, errors, rateLimits] = await Promise.all([
      this.prisma.analyticsEvent.deleteMany({ where: { createdAt: { lt: daysAgo(r.analyticsEvents, now) } } }),
      this.prisma.contactExchange.updateMany({
        where: { createdAt: { lt: daysAgo(r.exchangeIpHash, now) }, OR: [{ ipHash: { not: null } }, { userAgent: { not: null } }] },
        data: { ipHash: null, userAgent: null },
      }),
      this.prisma.contact.deleteMany({ where: { deletedAt: { lt: daysAgo(r.deletedContacts, now) } } }),
      this.prisma.notification.deleteMany({ where: { readAt: { lt: daysAgo(r.readNotifications, now) } } }),
      this.prisma.privacyRequest.deleteMany({
        where: { verifiedAt: null, status: 'OPEN', createdAt: { lt: daysAgo(r.unverifiedPrivacyRequests, now) } },
      }),
      this.prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
      this.prisma.otpCode.deleteMany({ where: { createdAt: { lt: daysAgo(1, now) } } }),
      this.prisma.errorEvent.deleteMany({ where: { lastSeenAt: { lt: daysAgo(r.errorEvents, now) } } }),
      this.prisma.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } }),
    ]);
    return {
      analyticsEventsDeleted: events.count,
      exchangesAnonymized: ipHashes.count,
      deletedContactsPurged: contacts.count,
      notificationsDeleted: notifications.count,
      unverifiedPrivacyRequestsDeleted: privacy.count,
      expiredSessionsDeleted: sessions.count,
      otpCodesDeleted: otps.count,
      errorEventsDeleted: errors.count,
      rateLimitWindowsDeleted: rateLimits.count,
    };
  }

  async daily() {
    const started = Date.now();
    const followUps = await this.followUpReminders();
    const retention = await this.retention();
    const result = { followUps, retention, ms: Date.now() - started };
    this.logger.log(`daily job ${JSON.stringify(result)}`);
    return result;
  }
}

@Controller()
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly audit: AuditService,
  ) {}

  /** Called by Vercel Cron (see vercel.json). */
  @Public()
  @Get('cron/daily')
  async cron(@Headers('authorization') auth?: string) {
    if (config.cronSecret) {
      if (!auth || !safeEqual(auth, `Bearer ${config.cronSecret}`)) throw new UnauthorizedException();
    } else if (config.isProd) {
      throw new ServiceUnavailableException('CRON_SECRET is not configured');
    }
    return this.jobs.daily();
  }

  /** Manual run from the admin console. */
  @PlatformAdmin()
  @Post('admin/jobs/:job/run')
  @HttpCode(200)
  async run(@CurrentUser() user: AuthUser, @Param('job') job: string) {
    let result: unknown;
    if (job === 'follow-ups') result = await this.jobs.followUpReminders();
    else if (job === 'retention') result = await this.jobs.retention();
    else if (job === 'daily') result = await this.jobs.daily();
    else throw new BadRequestException('Unknown job');
    await this.audit.log({ actorUserId: user.id, action: 'admin.job.run', entityType: 'job', entityId: job, meta: result as object });
    return result;
  }
}

@Module({ controllers: [JobsController], providers: [JobsService] })
export class JobsModule {}
