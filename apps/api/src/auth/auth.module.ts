import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Injectable,
  Logger,
  Module,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import { IsEmail, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import type { Response } from 'express';
import { type AppRequest, clientIp, Public, readSessionToken } from '../common/auth.js';
import { hmac, newOtp, randomToken, safeEqual, sha256 } from '../common/crypto.js';
import { normalizeEmail } from '../common/normalize.js';
import { config } from '../config.js';
import { MailService } from '../mail/mail.module.js';
import { type MailLocale, otpEmail } from '../mail/templates.js';
import { PrismaService } from '../prisma/prisma.service.js';

class RequestOtpDto {
  @IsEmail()
  email: string;

  @IsOptional()
  @IsIn(['en', 'ar'])
  locale?: MailLocale;
}

class VerifyOtpDto {
  @IsEmail()
  email: string;

  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async requestOtp(rawEmail: string, requestLocale?: MailLocale) {
    const email = normalizeEmail(rawEmail)!;
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await this.prisma.otpCode.count({ where: { email, createdAt: { gt: hourAgo } } });
    if (recent >= config.otpMaxPerHour) throw new BadRequestException('Too many codes requested. Try again later.');

    const code = newOtp();
    const otp = await this.prisma.otpCode.create({
      data: {
        email,
        codeHash: hmac(`${email}:${code}`, 'otp'),
        expiresAt: new Date(Date.now() + config.otpTtlMinutes * 60 * 1000),
      },
    });

    // Existing users get their saved language; new users the language of the page they signed in from.
    const user = await this.prisma.user.findUnique({ where: { email }, select: { locale: true } });
    const locale: MailLocale = user?.locale ?? requestLocale ?? 'en';
    try {
      await this.mail.send({ to: email, tag: 'otp', idempotencyKey: `otp-${otp.id}`, ...otpEmail(locale, code, config.otpTtlMinutes) });
    } catch (e) {
      // undelivered codes must not count against the user's hourly limit
      await this.prisma.otpCode.delete({ where: { id: otp.id } });
      throw e;
    }

    if (config.otpDevLog) this.logger.log(`OTP for ${email}: ${code}`);
    return { sent: true, ...(config.otpDevLog ? { devCode: code } : {}) };
  }

  async verifyOtp(rawEmail: string, code: string, meta: { ip?: string; userAgent?: string }) {
    const email = normalizeEmail(rawEmail)!;
    const otp = await this.prisma.otpCode.findFirst({
      where: { email, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.attempts >= config.otpMaxAttempts) {
      throw new BadRequestException('Code expired. Request a new one.');
    }
    if (!safeEqual(otp.codeHash, hmac(`${email}:${code}`, 'otp'))) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('Invalid code');
    }
    // Consume atomically so the same code can't create two sessions
    const consumed = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) throw new BadRequestException('Code already used');

    // Emails in PLATFORM_ADMIN_EMAILS are promoted on sign-in (never demoted here).
    const bootstrapAdmin = config.platformAdminEmails.includes(email);
    const user = await this.prisma.user.upsert({
      where: { email },
      create: { email, lastLoginAt: new Date(), isPlatformAdmin: bootstrapAdmin },
      update: { lastLoginAt: new Date(), ...(bootstrapAdmin ? { isPlatformAdmin: true } : {}) },
    });
    if (user.status !== 'ACTIVE') throw new BadRequestException('Account suspended');

    const token = randomToken();
    const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      },
    });
    return { token, expiresAt, user };
  }

  async logout(token: string | undefined) {
    if (token) await this.prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('request-otp')
  @HttpCode(200)
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.email, dto.locale);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify-otp')
  @HttpCode(200)
  async verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const { token, expiresAt, user } = await this.auth.verifyOtp(dto.email, dto.code, {
      ip: clientIp(req),
      userAgent: req.headers['user-agent'],
    });
    res.cookie(config.sessionCookie, token, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });
    return { user: { id: user.id, email: user.email, name: user.name }, isNewUser: !user.name };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readSessionToken(req));
    res.clearCookie(config.sessionCookie, { path: '/' });
    return { ok: true };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
