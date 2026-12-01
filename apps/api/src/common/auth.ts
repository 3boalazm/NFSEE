import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { config } from '../config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sha256 } from './crypto.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  isPlatformAdmin: boolean;
  sessionId: string;
}

export type AppRequest = Request & { user?: AuthUser; cookies?: Record<string, string> };

const IS_PUBLIC = 'isPublic';
const IS_PLATFORM_ADMIN = 'isPlatformAdmin';

/** Route needs no session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Route needs a platform (internal team) admin. */
export const PlatformAdmin = () => SetMetadata(IS_PLATFORM_ADMIN, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.user) throw new UnauthorizedException();
  return req.user;
});

export function readSessionToken(req: AppRequest): string | undefined {
  const fromCookie = req.cookies?.[config.sessionCookie];
  if (fromCookie) return fromCookie;
  const auth = req.headers.authorization;
  return auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
}

export function clientIp(req: Request): string | undefined {
  const fwd = req.headers['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0];
  return first?.trim() || req.socket.remoteAddress || undefined;
}

/** Visitor id: the web app's first-party cookie, or a header forwarded by the web server. */
export function visitorId(req: AppRequest): string | undefined {
  const header = req.headers['x-visitor-id'];
  const v = (Array.isArray(header) ? header[0] : header) ?? req.cookies?.[config.visitorCookie];
  return v && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : undefined;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const token = readSessionToken(req);

    if (token) {
      const session = await this.prisma.session.findUnique({
        where: { tokenHash: sha256(token) },
        include: { user: true },
      });
      if (session && session.expiresAt > new Date() && session.user.status === 'ACTIVE') {
        req.user = {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          isPlatformAdmin: session.user.isPlatformAdmin,
          sessionId: session.id,
        };
      }
    }

    if (isPublic) return true;
    if (!req.user) throw new UnauthorizedException('Sign in required');

    const needsAdmin = this.reflector.getAllAndOverride<boolean>(IS_PLATFORM_ADMIN, targets);
    if (needsAdmin && !req.user.isPlatformAdmin) throw new ForbiddenException();
    return true;
  }
}
