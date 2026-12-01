/** Emails for follow-ups, privacy requests, card orders and platform alerts. All values escaped. */
import { button, escapeHtml, layout, type MailLocale, type RenderedMail } from './templates.js';

function fmtDate(locale: MailLocale, d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', timeZone }).format(d);
}

export interface FollowUpItem {
  name: string;
  detail: string | null;
  dueAt: Date;
}

/** Daily digest of contacts whose follow-up date has arrived. */
export function followUpDigestEmail(
  locale: MailLocale,
  p: { items: FollowUpItem[]; total: number; listUrl: string; settingsUrl: string; timeZone: string },
): RenderedMail {
  const ar = locale === 'ar';
  const rows = p.items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-top:1px solid #e4e4e7;"><div style="font-weight:600;">${escapeHtml(i.name)}</div>${
          i.detail ? `<div style="color:#71717a;font-size:13px;">${escapeHtml(i.detail)}</div>` : ''
        }</td><td style="padding:10px 0;border-top:1px solid #e4e4e7;color:#71717a;font-size:13px;white-space:nowrap;text-align:${
          ar ? 'left' : 'right'
        };">${escapeHtml(fmtDate(locale, i.dueAt, p.timeZone))}</td></tr>`,
    )
    .join('');
  const more = p.total - p.items.length;
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 0;font-size:14px;">${rows}</table>`;
  const first = p.items[0]?.name ?? '';
  const subject = ar
    ? p.total === 1
      ? `متابعة النهارده: ${first}`
      : `عندك ${p.total} متابعات النهارده`
    : p.total === 1
      ? `Follow up today: ${first}`
      : `You have ${p.total} follow-ups today`;
  const heading = ar
    ? p.total === 1
      ? 'متابعة مستحقة النهارده'
      : `${p.total} متابعات مستحقة النهارده`
    : p.total === 1
      ? 'One follow-up is due'
      : `${p.total} follow-ups are due`;
  const moreLine = more > 0 ? `<p style="margin:8px 0 0;color:#71717a;font-size:13px;">${ar ? `و${more} غيرهم.` : `And ${more} more.`}</p>` : '';
  const settings = `<a href="${escapeHtml(p.settingsUrl)}" style="color:#71717a;">${ar ? 'الإعدادات' : 'Settings'}</a>`;
  return {
    subject,
    html: layout(
      locale,
      `<p style="margin:0;font-size:17px;font-weight:600;">${heading}</p>${table}${moreLine}<p style="margin:20px 0 0;">${button(
        p.listUrl,
        ar ? 'فتح المتابعات' : 'Open follow-ups',
      )}</p>`,
      ar ? `تقدر توقف رسائل المتابعة من ${settings}.` : `You can turn off follow-up emails in ${settings}.`,
    ),
    text: `${subject}\n${p.items.map((i) => `- ${i.name}${i.detail ? ` (${i.detail})` : ''}`).join('\n')}\n${p.listUrl}`,
  };
}

/** Confirms the requester owns the email before a privacy request is acted on. */
export function privacyVerifyEmail(locale: MailLocale, p: { verifyUrl: string; type: 'DELETE' | 'CORRECT' }): RenderedMail {
  if (locale === 'ar') {
    const what = p.type === 'DELETE' ? 'حذف بياناتك' : 'تصحيح بياناتك';
    return {
      subject: 'أكّد طلب الخصوصية على NFSEE',
      html: layout(
        'ar',
        `<p style="margin:0 0 12px;">وصلنا طلب ${what} المرتبطة بالبريد ده. اضغط الزر عشان تأكد إنك صاحب البريد، وبعدها هنراجع الطلب وننفذه.</p><p style="margin:20px 0;">${button(
          p.verifyUrl,
          'تأكيد الطلب',
        )}</p><p style="margin:0;color:#52525b;font-size:13px;">الرابط صالح لمدة 7 أيام.</p>`,
        'لو مش انت اللي طلبت، تجاهل الرسالة ومش هيحصل أي حاجة.',
      ),
      text: `أكّد طلب ${what}: ${p.verifyUrl}\nلو مش انت اللي طلبت، تجاهل الرسالة.`,
    };
  }
  const what = p.type === 'DELETE' ? 'delete your data' : 'correct your data';
  return {
    subject: 'Confirm your NFSEE privacy request',
    html: layout(
      'en',
      `<p style="margin:0 0 12px;">We received a request to ${what} linked to this email address. Confirm it's you, and we'll review and complete it.</p><p style="margin:20px 0;">${button(
        p.verifyUrl,
        'Confirm request',
      )}</p><p style="margin:0;color:#52525b;font-size:13px;">The link is valid for 7 days.</p>`,
      "If you didn't ask for this, ignore this email and nothing will happen.",
    ),
    text: `Confirm your request to ${what}: ${p.verifyUrl}\nIf you didn't ask for this, ignore this email.`,
  };
}

export function privacyDoneEmail(locale: MailLocale, p: { type: 'DELETE' | 'CORRECT'; removed: number }): RenderedMail {
  const ar = locale === 'ar';
  const body =
    p.type === 'DELETE'
      ? ar
        ? `تم تنفيذ طلب الحذف. حذفنا ${p.removed} سجل مرتبط ببريدك أو رقمك من حسابات مستخدمي NFSEE.`
        : `Your deletion request is complete. We removed ${p.removed} record(s) linked to your email or phone from NFSEE users' accounts.`
      : ar
        ? 'بعتنا طلب التصحيح لأصحاب الحسابات اللي عندهم بياناتك عشان يحدّثوها.'
        : 'We passed your correction request to the account holders who have your details so they can update them.';
  return {
    subject: ar ? 'تم تنفيذ طلب الخصوصية' : 'Your privacy request is complete',
    html: layout(locale, `<p style="margin:0;">${escapeHtml(body)}</p>`, 'NFSEE'),
    text: body,
  };
}

export function formatMoney(locale: MailLocale, minor: number, currency: string): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(minor / 100);
}

const ORDER_STATUS_TEXT: Record<string, { en: string; ar: string }> = {
  PENDING: { en: 'We received your order', ar: 'استلمنا طلبك' },
  CONFIRMED: { en: 'Your order is confirmed', ar: 'تم تأكيد طلبك' },
  IN_PRODUCTION: { en: 'Your cards are being made', ar: 'كروتك بتتصنع دلوقتي' },
  SHIPPED: { en: 'Your order is on its way', ar: 'طلبك في الطريق' },
  DELIVERED: { en: 'Your order was delivered', ar: 'طلبك اتسلّم' },
  CANCELLED: { en: 'Your order was cancelled', ar: 'طلبك اتلغى' },
};

/** Customer-facing order update (placed, confirmed, in production, shipped, delivered, cancelled). */
export function orderStatusEmail(
  locale: MailLocale,
  p: {
    number: string;
    status: string;
    quantity: number;
    total: string;
    orderUrl: string;
    paymentInstructions?: string | null;
    tracking?: string | null;
  },
): RenderedMail {
  const ar = locale === 'ar';
  const t = ORDER_STATUS_TEXT[p.status] ?? ORDER_STATUS_TEXT['PENDING']!;
  const title = ar ? t.ar : t.en;
  const lines = [
    ar ? `رقم الطلب: ${p.number}` : `Order: ${p.number}`,
    ar ? `عدد الكروت: ${p.quantity}` : `Cards: ${p.quantity}`,
    ar ? `الإجمالي: ${p.total}` : `Total: ${p.total}`,
    p.tracking ? (ar ? `رقم الشحنة: ${p.tracking}` : `Tracking: ${p.tracking}`) : null,
  ].filter((l): l is string => !!l);
  const pay = p.paymentInstructions
    ? `<div style="margin:16px 0 0;padding:12px 14px;background:#f4f4f5;border-radius:10px;font-size:14px;white-space:pre-line;">${escapeHtml(
        p.paymentInstructions,
      )}</div>`
    : '';
  const deliveredHint =
    p.status === 'DELIVERED'
      ? `<p style="margin:16px 0 0;">${
          ar ? 'فعّل كل كارت بكود التفعيل اللي في العلبة من صفحة "كروتي".' : 'Activate each card with the code in its packaging from "My Cards".'
        }</p>`
      : '';
  return {
    subject: `${title} — ${p.number}`,
    html: layout(
      locale,
      `<p style="margin:0;font-size:17px;font-weight:600;">${escapeHtml(title)}</p><p style="margin:12px 0 0;color:#52525b;">${lines
        .map(escapeHtml)
        .join('<br>')}</p>${pay}${deliveredHint}<p style="margin:20px 0 0;">${button(p.orderUrl, ar ? 'متابعة الطلب' : 'View order')}</p>`,
      ar ? 'لأي استفسار رد على الرسالة دي.' : 'Questions? Reply to this email.',
    ),
    text: `${title}\n${lines.join('\n')}${p.paymentInstructions ? `\n\n${p.paymentInstructions}` : ''}\n${p.orderUrl}`,
  };
}

/** Internal alerts to platform admins (English). */
export function adminAlertEmail(p: { subject: string; lines: string[]; url: string; cta: string }): RenderedMail {
  return {
    subject: p.subject,
    html: layout(
      'en',
      `<p style="margin:0;font-size:16px;font-weight:600;">${escapeHtml(p.subject)}</p><p style="margin:12px 0 0;color:#52525b;font-size:14px;">${p.lines
        .map(escapeHtml)
        .join('<br>')}</p><p style="margin:20px 0 0;">${button(p.url, p.cta)}</p>`,
      'NFSEE platform alert',
    ),
    text: `${p.subject}\n${p.lines.join('\n')}\n${p.url}`,
  };
}
