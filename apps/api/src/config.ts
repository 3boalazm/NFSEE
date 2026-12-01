try {
  process.loadEnvFile();
} catch {
  // env may be provided by the host
}

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing env var ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  publicWebUrl: required('PUBLIC_WEB_URL', 'http://localhost:3000').replace(/\/$/, ''),
  appSecret: required('APP_SECRET', isProd ? undefined : 'dev-only-secret'),
  otpDevLog: !isProd && process.env.OTP_DEV_LOG === 'true',
  // Without it in production, sign-in returns 503 (public profiles keep working).
  resendApiKey: process.env.RESEND_API_KEY || null,
  // Comma-separated emails that become platform admins when they sign in (bootstrap for production).
  platformAdminEmails: (process.env.PLATFORM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  // Must be on a domain verified in Resend. For a quick test without a domain use
  // "NFSEE <onboarding@resend.dev>" (Resend only delivers that to your own account email).
  mailFrom: process.env.MAIL_FROM || 'NFSEE <onboarding@resend.dev>',
  sessionCookie: 'nfsee_session',
  visitorCookie: 'nfsee_vid',
  sessionTtlDays: 30,
  otpTtlMinutes: 10,
  otpMaxAttempts: 5,
  otpMaxPerHour: isProd ? 5 : 30,
  activationCodeTtlDays: 365,
  inviteTtlDays: 14,
  consentPolicyVersion: '2026-12-01',
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  // Set automatically when a Vercel Blob store is connected to the project.
  blobToken: process.env.BLOB_READ_WRITE_TOKEN || null,

  // Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Required in production.
  cronSecret: process.env.CRON_SECRET || null,
  // Business day boundaries for follow-up reminders.
  timeZone: process.env.APP_TIME_ZONE || 'Africa/Cairo',

  // Shared rate-limit store (Upstash Redis REST). Vercel's Upstash integration sets KV_REST_API_*.
  redisUrl: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || null,
  redisToken: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || null,

  // Data retention (days)
  retention: {
    analyticsEvents: intEnv('RETENTION_ANALYTICS_DAYS', 395),
    exchangeIpHash: intEnv('RETENTION_IP_HASH_DAYS', 90),
    deletedContacts: intEnv('RETENTION_DELETED_CONTACTS_DAYS', 30),
    readNotifications: 180,
    unverifiedPrivacyRequests: 30,
    errorEvents: 90,
  },
  privacyVerifyTtlDays: 7,

  // Card orders. Amounts in piastres (1 EGP = 100). Override with env (whole EGP).
  orders: {
    currency: 'EGP',
    unitPrice: {
      PVC_STANDARD: intEnv('PRICE_PVC_EGP', 350) * 100,
      METAL: intEnv('PRICE_METAL_EGP', 1200) * 100,
    } as Record<string, number>,
    shipping: intEnv('SHIPPING_EGP', 70) * 100,
    maxQuantity: 500,
    // Payment details shown to the customer. A method is offered only when its details are set.
    instapay: multiline(process.env.PAYMENT_INSTAPAY),
    bankTransfer: multiline(process.env.PAYMENT_BANK),
  },
};

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Env values can't easily hold line breaks; accept a literal backslash-n as one. */
function multiline(v: string | undefined): string | null {
  return v ? v.replace(/\\n/g, '\n').trim() || null : null;
}
