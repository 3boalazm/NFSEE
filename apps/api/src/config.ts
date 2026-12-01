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
};
