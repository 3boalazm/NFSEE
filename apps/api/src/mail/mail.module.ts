import { Global, Injectable, Logger, Module, ServiceUnavailableException } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { config } from '../config.js';
import type { RenderedMail } from './templates.js';

export interface OutgoingMail extends RenderedMail {
  to: string;
  /** Resend tag for filtering in the dashboard, e.g. "otp", "invite". */
  tag: string;
  replyTo?: string;
  /** Prevents duplicate sends if a request is retried. */
  idempotencyKey?: string;
}

/**
 * Transactional email via Resend's REST API (https://resend.com/docs/api-reference/emails/send-email).
 * Without RESEND_API_KEY (local dev) emails are logged instead of sent.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');

  get enabled() {
    return !!config.resendApiKey;
  }

  /** Sends or throws. Use for mail the user is waiting on (sign-in codes). */
  async send(mail: OutgoingMail): Promise<{ id: string | null }> {
    if (!this.enabled) {
      if (config.isProd) {
        this.logger.error(`RESEND_API_KEY is not set; ${mail.tag} email not sent`);
        throw new ServiceUnavailableException('Email is not configured yet. Please try again later.');
      }
      this.logger.log(`[dev, not sent] to=${mail.to} subject="${mail.subject}"`);
      return { id: null };
    }
    let res: Response;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.resendApiKey}`,
          'Content-Type': 'application/json',
          ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: config.mailFrom,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
          tags: [{ name: 'type', value: mail.tag }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      this.logger.error(`Resend request failed (${mail.tag}): ${(e as Error).message}`);
      throw new ServiceUnavailableException('Email service unavailable. Please try again.');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      // never log the recipient's full address alongside provider errors in production logs
      this.logger.error(`Resend rejected ${mail.tag} email: ${res.status} ${body.slice(0, 300)}`);
      throw new ServiceUnavailableException('Email could not be sent. Please try again.');
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { id: data.id ?? null };
  }

  /** Fire-and-forget for notifications: failures are logged, never surfaced to the caller. */
  sendInBackground(mail: OutgoingMail): void {
    runInBackground(
      this.send(mail).catch((e: Error) => this.logger.warn(`Background ${mail.tag} email not sent: ${e.message}`)),
    );
  }
}

/**
 * Keeps work alive after the response is sent. On Vercel the function is otherwise frozen
 * as soon as the response ends; elsewhere the promise simply runs to completion.
 */
export function runInBackground(p: Promise<unknown>): void {
  try {
    waitUntil(p);
  } catch {
    void p;
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
