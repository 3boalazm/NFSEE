import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, Logger, Optional, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { config } from '../config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AppRequest, clientIp } from './auth.js';

/**
 * Rate limiter (replaces @nestjs/throttler, which is CommonJS and cannot load
 * @nestjs/common v12 ESM on Vercel's runtime).
 *
 * Routes with an explicit @Throttle (sign-in, OTP, public card endpoints, orders, uploads) count in
 * a store shared by every instance: Upstash Redis when configured (UPSTASH_REDIS_REST_* or Vercel's
 * KV_REST_API_*), otherwise the Postgres table `rate_limits`. Everything else only has the coarse
 * default limit, counted in memory per instance so ordinary requests cost no extra round trip.
 * If the shared store is slow or down, counting falls back to memory for 30 s.
 * Fixed windows per client IP + route.
 */
export interface ThrottleLimit {
  limit: number;
  /** window in milliseconds */
  ttl: number;
}

const THROTTLE_KEY = 'nfsee:throttle';
const DEFAULT_LIMIT: ThrottleLimit = { limit: 300, ttl: 60_000 };
const REDIS_TIMEOUT_MS = 300;
// Neon may need a moment to wake a suspended compute; the request itself would wait for it anyway.
const PG_TIMEOUT_MS = 1500;

/** Same call shape as @nestjs/throttler: @Throttle({ default: { limit, ttl } }) */
export const Throttle = (opts: { default: ThrottleLimit }) => SetMetadata(THROTTLE_KEY, opts.default);

export interface Hit {
  count: number;
  resetAt: number;
}

export interface CounterStore {
  hit(key: string, ttl: number, now: number): Promise<Hit>;
}

export class MemoryStore implements CounterStore {
  private readonly hits = new Map<string, Hit>();
  private lastSweep = Date.now();

  hit(key: string, ttl: number, now: number): Promise<Hit> {
    this.sweep(now);
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + ttl };
      this.hits.set(key, entry);
    }
    entry.count++;
    return Promise.resolve({ ...entry });
  }

  /** Drop expired windows so memory stays bounded on long-lived instances. */
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}

/** Upstash Redis over its REST API: INCR + PEXPIRE NX in one pipeline round trip. */
export class UpstashStore implements CounterStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async hit(key: string, ttl: number, now: number): Promise<Hit> {
    const window = Math.floor(now / ttl);
    const k = `rl:${key}:${window}`;
    const res = await this.fetchFn(`${this.url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([
        ['INCR', k],
        ['PEXPIRE', k, String(ttl), 'NX'],
      ]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Upstash ${res.status}`);
    const out = (await res.json()) as { result?: number; error?: string }[];
    const count = out[0]?.result;
    if (typeof count !== 'number') throw new Error(out[0]?.error ?? 'Unexpected Upstash response');
    return { count, resetAt: (window + 1) * ttl };
  }
}

/** The part of PrismaClient the Postgres store needs. */
export interface RawQueryRunner {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<T>;
}

/**
 * Postgres fallback for shared counters: one atomic upsert per hit on `rate_limits`.
 * Expired rows are deleted by the daily retention job.
 */
export class PostgresStore implements CounterStore {
  constructor(
    private readonly db: RawQueryRunner,
    private readonly timeoutMs = PG_TIMEOUT_MS,
  ) {}

  async hit(key: string, ttl: number, now: number): Promise<Hit> {
    const window = Math.floor(now / ttl);
    const resetAt = (window + 1) * ttl;
    const query = this.db.$queryRaw<{ count: number | bigint }[]>`
      INSERT INTO "rate_limits" ("key", "count", "expiresAt")
      VALUES (${`${key}:${window}`}, 1, ${new Date(resetAt)})
      ON CONFLICT ("key") DO UPDATE SET "count" = "rate_limits"."count" + 1
      RETURNING "count"`;
    const rows = await withTimeout(Promise.resolve(query), this.timeoutMs);
    const count = Number(rows[0]?.count);
    if (!Number.isFinite(count)) throw new Error('Unexpected rate-limit row');
    return { count, resetAt };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class ThrottleGuard implements CanActivate {
  private readonly logger = new Logger('Throttle');
  private readonly memory = new MemoryStore();
  private shared: CounterStore | null;
  private sharedDownUntil = 0;

  constructor(
    private readonly reflector: Reflector,
    @Optional() prisma?: PrismaService,
  ) {
    this.shared =
      config.redisUrl && config.redisToken
        ? new UpstashStore(config.redisUrl, config.redisToken)
        : prisma
          ? new PostgresStore(prisma)
          : null;
  }

  /** Replaces the shared store (tests). */
  useSharedStore(store: CounterStore | null) {
    this.shared = store;
    this.sharedDownUntil = 0;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const explicit = this.reflector.getAllAndOverride<ThrottleLimit | undefined>(THROTTLE_KEY, [ctx.getHandler(), ctx.getClass()]);
    const rule = explicit ?? DEFAULT_LIMIT;
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const now = Date.now();
    const key = `${clientIp(req) ?? 'unknown'}|${ctx.getClass().name}.${ctx.getHandler().name}`;

    const entry = explicit ? await this.hit(key, rule.ttl, now) : await this.memory.hit(key, rule.ttl, now);
    res.setHeader('X-RateLimit-Limit', String(rule.limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, rule.limit - entry.count)));
    if (entry.count > rule.limit) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      throw new HttpException('Too many requests. Please slow down.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private async hit(key: string, ttl: number, now: number): Promise<Hit> {
    if (this.shared && now >= this.sharedDownUntil) {
      try {
        return await this.shared.hit(key, ttl, now);
      } catch (e) {
        // fail over to per-instance counting for 30s, then try the shared store again
        this.sharedDownUntil = now + 30_000;
        this.logger.warn(`Shared rate-limit store unavailable, using memory: ${(e as Error).message}`);
      }
    }
    return this.memory.hit(key, ttl, now);
  }
}
