import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottleGuard } from './common/throttle.js';
import { AdminModule } from './admin/admin.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CardsModule } from './cards/cards.module.js';
import { AccessModule } from './common/access.js';
import { AuditModule } from './common/audit.service.js';
import { AuthGuard, Public } from './common/auth.js';
import { ContactsModule } from './contacts/contacts.module.js';
import { MailModule } from './mail/mail.module.js';
import { MeModule } from './me/me.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PrismaModule } from './prisma/prisma.service.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { PublicModule } from './public/public.module.js';
import { StorageModule } from './storage/storage.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { MonitoringModule } from './monitoring/monitoring.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';

@Controller()
class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true, service: 'nfsee-api' };
  }
}

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AccessModule,
    MailModule,
    NotificationsModule,
    StorageModule,
    AuthModule,
    MeModule,
    ProfilesModule,
    CardsModule,
    ContactsModule,
    AnalyticsModule,
    PublicModule,
    OrganizationsModule,
    AdminModule,
    OrdersModule,
    PrivacyModule,
    JobsModule,
    MonitoringModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottleGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
