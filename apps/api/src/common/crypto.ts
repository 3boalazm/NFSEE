import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
// Activation codes avoid ambiguous characters (0/O, 1/I/L)
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function randomString(length: number, alphabet = BASE62): string {
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** Opaque secret token (sessions, invites). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmac(value: string, purpose: string): string {
  return createHmac('sha256', `${config.appSecret}:${purpose}`).update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** 12 base62 chars ≈ 71 bits — unguessable card URL token. */
export function newCardToken(): string {
  return randomString(12);
}

/** Printed activation code, e.g. "K7QM-4XPA-9TRC". */
export function newActivationCode(): string {
  const raw = randomString(12, CODE_ALPHABET);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

export function normalizeActivationCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function activationCodeHash(code: string): string {
  return hmac(normalizeActivationCode(code), 'activation');
}

export function newOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * Daily-rotating visitor hash. A "unique visitor" = distinct browser cookie per
 * day window; the raw cookie id is never stored.
 */
export function visitorHash(visitorId: string | undefined, day = new Date()): string | null {
  if (!visitorId) return null;
  const d = day.toISOString().slice(0, 10);
  return hmac(`${visitorId}:${d}`, 'visitor').slice(0, 32);
}

export function ipHash(ip: string | undefined): string | null {
  return ip ? hmac(ip, 'ip').slice(0, 32) : null;
}
