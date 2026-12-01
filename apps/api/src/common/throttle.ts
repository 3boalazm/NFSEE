import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { type AppRequest, clientIp } from './auth.js';

/**
 * Minimal in-memory rate limiter (replaces @nestjs/throttler, which is CommonJS and
 * cannot load @nestjs/common v12 ESM on Vercel's runtime).
 *
 * Limits are per client IP + route, per instance. That is a first line of defence;
 * the security-critical limits (OTP per email per hour, activation codes) are enforced
 * in the database. For global limits use Vercel Firewall rate limiting or Upstash Redis.
 */
export interface ThrottleLimit {
  limit: number;
  /** window in milliseconds */
  ttl: number;
}

const THROTTLE_KEY = 'nfsee:throttle';
const DEFAULT_LIMIT: ThrottleLimit = { limit: 300, ttl: 60_000 };

/** Same call shape as @nestjs/throttler: @Throttle({ default: { limit, ttl } }) */
export const Throttle = (opts: { default: ThrottleLimit }) => SetMetadata(THROTTLE_KEY, opts.default);

@Injectable()
export class ThrottleGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const rule =
      this.reflector.getAllAndOverride<ThrottleLimit>(THROTTLE_KEY, [ctx.getHandler(), ctx.getClass()]) ?? DEFAULT_LIMIT;
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const now = Date.now();
    this.sweep(now);

    const key = `${clientIp(req) ?? 'unknown'}|${ctx.getClass().name}.${ctx.getHandler().name}`;
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + rule.ttl };
      this.hits.set(key, entry);
    }
    entry.count++;

    res.setHeader('X-RateLimit-Limit', String(rule.limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, rule.limit - entry.count)));
    if (entry.count > rule.limit) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      throw new HttpException('Too many requests. Please slow down.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  /** Drop expired windows so memory stays bounded on long-lived instances. */
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}
