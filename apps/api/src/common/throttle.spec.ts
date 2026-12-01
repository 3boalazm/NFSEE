import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { type CounterStore, MemoryStore, PostgresStore, type RawQueryRunner, ThrottleGuard, UpstashStore } from './throttle.js';

function ctx(ip = '1.1.1.1') {
  const headers: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => (headers[k] = v) };
  const req = { ip, headers: { 'x-forwarded-for': ip }, socket: { remoteAddress: ip } };
  class Ctl {}
  function handler() {}
  return {
    headers,
    context: {
      getHandler: () => handler,
      getClass: () => Ctl,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as never,
  };
}

function guard(limit: number, shared: CounterStore | null = null) {
  const reflector = { getAllAndOverride: () => ({ limit, ttl: 60_000 }) } as unknown as Reflector;
  const g = new ThrottleGuard(reflector);
  g.useSharedStore(shared);
  return g;
}

describe('MemoryStore', () => {
  it('counts within a window and resets after it', async () => {
    const s = new MemoryStore();
    expect((await s.hit('k', 1000, 0)).count).toBe(1);
    expect((await s.hit('k', 1000, 500)).count).toBe(2);
    expect((await s.hit('k', 1000, 1000)).count).toBe(1);
  });
});

describe('UpstashStore', () => {
  it('sends INCR + PEXPIRE NX in one pipeline and reads the count', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify([{ result: 3 }, { result: 0 }]), { status: 200 }));
    const s = new UpstashStore('https://r.example/', 'tok', fetchFn as unknown as typeof fetch);
    const hit = await s.hit('ip|C.h', 60_000, 125_000);
    expect(hit).toEqual({ count: 3, resetAt: 180_000 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://r.example/pipeline');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body as string)).toEqual([
      ['INCR', 'rl:ip|C.h:2'],
      ['PEXPIRE', 'rl:ip|C.h:2', '60000', 'NX'],
    ]);
  });

  it('throws on a Redis error so the guard can fall back', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify([{ error: 'WRONGPASS' }]), { status: 200 }));
    const s = new UpstashStore('https://r', 't', fetchFn as unknown as typeof fetch);
    await expect(s.hit('k', 1000, 0)).rejects.toThrow('WRONGPASS');
  });
});

describe('PostgresStore', () => {
  it('upserts the window row and returns its count', async () => {
    const queryRaw = vi.fn(async (..._args: unknown[]) => [{ count: 4 }]);
    const s = new PostgresStore({ $queryRaw: queryRaw } as unknown as RawQueryRunner);
    expect(await s.hit('ip|C.h', 60_000, 125_000)).toEqual({ count: 4, resetAt: 180_000 });
    const [sql, key, expires] = queryRaw.mock.calls[0] as [TemplateStringsArray, string, Date];
    expect(sql.join('?')).toMatch(/ON CONFLICT \("key"\) DO UPDATE/);
    expect(key).toBe('ip|C.h:2');
    expect(expires.getTime()).toBe(180_000);
  });

  it('times out so the guard can fall back', async () => {
    const s = new PostgresStore({ $queryRaw: () => new Promise(() => {}) } as unknown as RawQueryRunner, 20);
    await expect(s.hit('k', 1000, 0)).rejects.toThrow('timed out');
  });
});

describe('ThrottleGuard', () => {
  it('blocks after the limit with Retry-After, per IP', async () => {
    const g = guard(2);
    const a = ctx('1.1.1.1');
    await g.canActivate(a.context);
    await g.canActivate(a.context);
    await expect(g.canActivate(a.context)).rejects.toBeInstanceOf(HttpException);
    expect(Number(a.headers['Retry-After'])).toBeGreaterThan(0);
    await expect(g.canActivate(ctx('2.2.2.2').context)).resolves.toBe(true);
  });

  it('uses the shared store when available', async () => {
    const hit = vi.fn(async () => ({ count: 99, resetAt: Date.now() + 1000 }));
    const shared: CounterStore = { hit };
    await expect(guard(5, shared).canActivate(ctx().context)).rejects.toBeInstanceOf(HttpException);
    expect(hit).toHaveBeenCalledOnce();
  });

  it('keeps the default limit in memory (no shared-store round trip on ordinary routes)', async () => {
    const hit = vi.fn(async () => ({ count: 1, resetAt: Date.now() + 1000 }));
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const g = new ThrottleGuard(reflector);
    g.useSharedStore({ hit });
    await expect(g.canActivate(ctx().context)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('falls back to memory when the shared store fails', async () => {
    const hit = vi.fn(async () => Promise.reject(new Error('down')));
    const g = guard(5, { hit });
    await expect(g.canActivate(ctx().context)).resolves.toBe(true);
    await expect(g.canActivate(ctx().context)).resolves.toBe(true);
    // circuit open: Redis isn't retried on every request
    expect(hit).toHaveBeenCalledOnce();
  });
});
