import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { PlatformAdmin, Public } from '../common/auth.js';
import { requestLocale, translateErrorBody } from '../common/error-i18n.js';
import { Throttle } from '../common/throttle.js';
import { runInBackground } from '../mail/mail.module.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CapturedError {
  source: 'api' | 'web' | 'browser';
  name?: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  meta?: Record<string, unknown>;
}

/** Strips ids/numbers so the same bug groups together. */
export function fingerprint(e: Pick<CapturedError, 'source' | 'name' | 'message' | 'stack' | 'route'>): string {
  const msg = e.message
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<uuid>')
    .replace(/\bc[a-z0-9]{20,}\b/g, '<id>')
    .replace(/\d+/g, '#')
    .slice(0, 300);
  const frame = (e.stack ?? '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('at ') && !l.includes('node_modules') && !l.includes('node:'));
  const route = (e.route ?? '').replace(/\/[A-Za-z0-9_-]{12,}/g, '/:id').replace(/\/\d+/g, '/:n');
  return createHash('sha1').update([e.source, e.name ?? '', msg, frame ?? '', route].join('|')).digest('hex');
}

@Injectable()
export class ErrorsService {
  private readonly logger = new Logger('Errors');
  private alertsThisHour = 0;
  private hourStart = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Records an error (grouped). Alerts admins on a new error or a regression. Never throws. */
  capture(e: CapturedError): void {
    runInBackground(this.record(e).catch((err: Error) => this.logger.warn(`capture failed: ${err.message}`)));
  }

  private async record(e: CapturedError) {
    const fp = fingerprint(e);
    const message = `${e.name && !e.message.startsWith(e.name) ? `${e.name}: ` : ''}${e.message}`.slice(0, 1000);
    const now = new Date();
    const existing = await this.prisma.errorEvent.findUnique({ where: { fingerprint: fp }, select: { id: true, resolvedAt: true } });
    const meta = (e.meta ?? {}) as object;
    if (existing) {
      await this.prisma.errorEvent.update({
        where: { fingerprint: fp },
        data: { count: { increment: 1 }, lastSeenAt: now, lastMeta: meta, resolvedAt: null, stack: e.stack?.slice(0, 8000) },
      });
    } else {
      await this.prisma.errorEvent.upsert({
        where: { fingerprint: fp },
        create: {
          fingerprint: fp,
          source: e.source,
          message,
          stack: e.stack?.slice(0, 8000),
          route: e.route?.slice(0, 300),
          lastMeta: meta,
        },
        update: { count: { increment: 1 }, lastSeenAt: now },
      });
    }
    const isNew = !existing;
    const regressed = !!existing?.resolvedAt;
    if ((isNew || regressed) && this.allowAlert()) {
      await this.notifications.alertAdmins({
        type: 'error.new',
        subject: `${regressed ? 'Regression' : 'New error'} (${e.source}): ${message.slice(0, 90)}`,
        lines: [e.route ? `Route: ${e.route}` : 'Route: n/a', `Seen at: ${now.toISOString()}`],
        link: '/admin/errors',
        cta: 'Open errors',
      });
    }
  }

  /** At most 10 alert emails per hour per instance, so an outage doesn't flood inboxes. */
  private allowAlert() {
    if (Date.now() - this.hourStart > 3_600_000) {
      this.hourStart = Date.now();
      this.alertsThisHour = 0;
    }
    return ++this.alertsThisHour <= 10;
  }
}

/**
 * Global filter: same responses as Nest's default, plus every 5xx / unexpected error is
 * logged and recorded in error_events.
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  constructor(private readonly errors: ErrorsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      const err = exception instanceof Error ? exception : new Error(String(exception));
      const route = `${req.method} ${req.route?.path ?? req.path}`;
      this.logger.error(`${route} → ${status}: ${err.message}`, err.stack);
      this.errors.capture({
        source: 'api',
        name: err.name,
        message: err.message || 'Unknown error',
        stack: err.stack,
        route,
        meta: { status, requestId: req.headers['x-vercel-id'] ?? null },
      });
    }

    if (res.headersSent) return;
    // customer-facing errors in the visitor's language; the admin console is English-only
    const locale = /^\/(admin|cron)(\/|$)/.test(req.path) ? 'en' : requestLocale(req);
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      res.status(status).json(translateErrorBody(typeof body === 'string' ? { statusCode: status, message: body } : body, locale));
      return;
    }
    res.status(500).json(translateErrorBody({ statusCode: 500, message: 'Internal server error' }, locale));
  }
}

class ClientErrorDto {
  @IsIn(['web', 'browser']) source: 'web' | 'browser';
  @IsString() @MaxLength(1000) message: string;
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(8000) stack?: string;
  @IsOptional() @IsString() @MaxLength(300) route?: string;
  @IsOptional() @IsString() @MaxLength(100) digest?: string;
}

class ErrorsQuery {
  @IsOptional() @IsIn(['open', 'resolved', 'all']) state?: 'open' | 'resolved' | 'all';
}

@Controller()
export class MonitoringController {
  constructor(
    private readonly errors: ErrorsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Error reports from the Next.js server (onRequestError) and browsers (error boundaries). */
  @Public()
  @Post('public/errors')
  @HttpCode(202)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  report(@Body() dto: ClientErrorDto) {
    this.errors.capture({
      source: dto.source,
      name: dto.name,
      message: dto.message,
      stack: dto.stack,
      route: dto.route,
      meta: dto.digest ? { digest: dto.digest } : undefined,
    });
    return { ok: true };
  }

  @PlatformAdmin()
  @Get('admin/errors')
  async list(@Query() q: ErrorsQuery) {
    const state = q.state ?? 'open';
    const where = state === 'open' ? { resolvedAt: null } : state === 'resolved' ? { resolvedAt: { not: null } } : {};
    const [items, open] = await Promise.all([
      this.prisma.errorEvent.findMany({ where, orderBy: { lastSeenAt: 'desc' }, take: 200 }),
      this.prisma.errorEvent.count({ where: { resolvedAt: null } }),
    ]);
    return { items, open };
  }

  @PlatformAdmin()
  @Post('admin/errors/:id/resolve')
  @HttpCode(200)
  resolve(@Param('id') id: string) {
    return this.prisma.errorEvent.update({ where: { id }, data: { resolvedAt: new Date() } });
  }
}

@Module({
  controllers: [MonitoringController],
  providers: [ErrorsService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
  exports: [ErrorsService],
})
export class MonitoringModule {}
