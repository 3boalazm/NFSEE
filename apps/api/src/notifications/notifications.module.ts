import { Controller, Get, Global, HttpCode, Injectable, Logger, Module, Post } from '@nestjs/common';
import { config } from '../config.js';
import { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.module.js';
import { adminAlertEmail } from '../mail/templates-ops.js';
import { type AuthUser, CurrentUser } from '../common/auth.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  notify(
    data: { userId: string; type: string; title: string; body?: string; link?: string },
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    return tx.notification.create({ data });
  }

  /** Active platform admins, plus bootstrap emails from PLATFORM_ADMIN_EMAILS. */
  async platformAdmins() {
    const users = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', OR: [{ isPlatformAdmin: true }, { email: { in: config.platformAdminEmails } }] },
      select: { id: true, email: true },
    });
    const emails = new Set([...users.map((u) => u.email), ...config.platformAdminEmails]);
    return { userIds: users.map((u) => u.id), emails: [...emails] };
  }

  /** In-app notification + email to every platform admin. Never throws. */
  async alertAdmins(a: { type: string; subject: string; lines: string[]; link: string; cta: string; idempotencyKey?: string }) {
    try {
      const { userIds, emails } = await this.platformAdmins();
      if (userIds.length) {
        await this.prisma.notification.createMany({
          data: userIds.map((userId) => ({ userId, type: a.type, title: a.subject, body: a.lines[0], link: a.link })),
        });
      }
      for (const to of emails) {
        this.mail.sendInBackground({
          to,
          tag: a.type.replace(/[^a-z0-9_-]/gi, '-'),
          idempotencyKey: a.idempotencyKey ? `${a.idempotencyKey}-${to}` : undefined,
          ...adminAlertEmail({ subject: a.subject, lines: a.lines, url: `${config.publicWebUrl}${a.link}`, cta: a.cta }),
        });
      }
    } catch (e) {
      this.logger.warn(`Admin alert failed: ${(e as Error).message}`);
    }
  }

  private readonly logger = new Logger('Notifications');
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return { items, unread };
  }

  @Post('read-all')
  @HttpCode(200)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
