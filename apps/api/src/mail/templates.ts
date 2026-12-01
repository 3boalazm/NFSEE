/** Bilingual transactional email templates. All dynamic values are HTML-escaped. */

export type MailLocale = 'en' | 'ar';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function layout(locale: MailLocale, body: string, footer: string): string {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const font = locale === 'ar' ? "Tahoma, 'Segoe UI', Arial, sans-serif" : "'Segoe UI', Helvetica, Arial, sans-serif";
  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;font-family:${font};color:#111114;" dir="${dir}">
<tr><td style="padding:28px 32px 0;font-size:18px;font-weight:700;letter-spacing:-0.2px;">NFSEE</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:15px;line-height:1.6;text-align:${locale === 'ar' ? 'right' : 'left'};">${body}</td></tr>
</table>
<p style="max-width:480px;margin:16px auto 0;font-family:${font};font-size:12px;line-height:1.5;color:#71717a;text-align:center;" dir="${dir}">${footer}</p>
</td></tr>
</table>
</body>
</html>`;
}

export function button(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:#111114;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">${escapeHtml(label)}</a>`;
}

export function otpEmail(locale: MailLocale, code: string, ttlMinutes: number): RenderedMail {
  const c = escapeHtml(code);
  const codeBox = `<div dir="ltr" style="margin:20px 0;font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;background:#f4f4f5;border-radius:12px;padding:16px 0;font-family:'Courier New',monospace;">${c}</div>`;
  if (locale === 'ar') {
    return {
      subject: `كود الدخول إلى NFSEE: ${code}`,
      html: layout(
        'ar',
        `<p style="margin:0 0 4px;">استخدم هذا الكود لتسجيل الدخول:</p>${codeBox}<p style="margin:0;color:#52525b;">الكود صالح لمدة ${ttlMinutes} دقائق ويُستخدم مرة واحدة فقط.</p>`,
        'إذا لم تطلب هذا الكود يمكنك تجاهل الرسالة. لن نطلب منك هذا الكود أبدًا عبر الهاتف أو الرسائل.',
      ),
      text: `كود الدخول إلى NFSEE: ${code}\nصالح لمدة ${ttlMinutes} دقائق ويُستخدم مرة واحدة.\nإذا لم تطلب هذا الكود تجاهل الرسالة.`,
    };
  }
  return {
    subject: `Your NFSEE sign-in code: ${code}`,
    html: layout(
      'en',
      `<p style="margin:0 0 4px;">Use this code to sign in:</p>${codeBox}<p style="margin:0;color:#52525b;">It expires in ${ttlMinutes} minutes and works only once.</p>`,
      "If you didn't request this code, you can ignore this email. We'll never ask you for it by phone or message.",
    ),
    text: `Your NFSEE sign-in code: ${code}\nIt expires in ${ttlMinutes} minutes and works only once.\nIf you didn't request it, ignore this email.`,
  };
}

export function inviteEmail(
  locale: MailLocale,
  p: { orgName: string; inviterName: string; inviteUrl: string; expiresAt: Date },
): RenderedMail {
  const org = escapeHtml(p.orgName);
  const who = escapeHtml(p.inviterName);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' }).format(p.expiresAt);
  if (locale === 'ar') {
    return {
      subject: `دعوة للانضمام إلى ${p.orgName} على NFSEE`,
      html: layout(
        'ar',
        `<p style="margin:0 0 12px;">دعاك <strong>${who}</strong> للانضمام إلى فريق <strong>${org}</strong> على NFSEE لإدارة كارتك وهويتك الرقمية وجهات اتصالك.</p><p style="margin:20px 0;">${button(p.inviteUrl, 'قبول الدعوة')}</p><p style="margin:0;color:#52525b;font-size:13px;">الدعوة صالحة حتى ${escapeHtml(date)}. سجّل الدخول بنفس البريد الذي وصلتك عليه الرسالة.</p>`,
        'إذا لم تكن تتوقع هذه الدعوة يمكنك تجاهلها.',
      ),
      text: `دعاك ${p.inviterName} للانضمام إلى ${p.orgName} على NFSEE.\nقبول الدعوة: ${p.inviteUrl}\nصالحة حتى ${date}.`,
    };
  }
  return {
    subject: `Join ${p.orgName} on NFSEE`,
    html: layout(
      'en',
      `<p style="margin:0 0 12px;"><strong>${who}</strong> invited you to join <strong>${org}</strong> on NFSEE to manage your NFC card, digital identity and contacts.</p><p style="margin:20px 0;">${button(p.inviteUrl, 'Accept invite')}</p><p style="margin:0;color:#52525b;font-size:13px;">This invite is valid until ${escapeHtml(date)}. Sign in with the email address this message was sent to.</p>`,
      "If you weren't expecting this invite, you can ignore it.",
    ),
    text: `${p.inviterName} invited you to join ${p.orgName} on NFSEE.\nAccept: ${p.inviteUrl}\nValid until ${date}.`,
  };
}

export function newContactEmail(
  locale: MailLocale,
  p: { contactName: string; detail: string | null; contactUrl: string; merged: boolean },
): RenderedMail {
  const name = escapeHtml(p.contactName);
  const detail = p.detail ? `<p style="margin:4px 0 0;color:#52525b;">${escapeHtml(p.detail)}</p>` : '';
  if (locale === 'ar') {
    const title = p.merged ? `${p.contactName} شارك بياناته مرة أخرى` : `جهة اتصال جديدة: ${p.contactName}`;
    return {
      subject: title,
      html: layout(
        'ar',
        `<p style="margin:0;font-size:17px;font-weight:600;">${name}</p>${detail}<p style="margin:16px 0 0;">${p.merged ? 'شارك بياناته مرة أخرى من خلال بروفايلك، وتم دمجها مع جهة الاتصال الموجودة.' : 'شارك بياناته معك من خلال بروفايلك.'} أضف ملاحظة أو موعد متابعة الآن قبل أن تنسى.</p><p style="margin:20px 0 0;">${button(p.contactUrl, 'فتح جهة الاتصال')}</p>`,
        'تصلك هذه الرسالة لأن شخصًا شارك بياناته عبر بروفايلك على NFSEE.',
      ),
      text: `${title}\n${p.detail ?? ''}\nافتح جهة الاتصال: ${p.contactUrl}`,
    };
  }
  const title = p.merged ? `${p.contactName} shared their details again` : `New contact: ${p.contactName}`;
  return {
    subject: title,
    html: layout(
      'en',
      `<p style="margin:0;font-size:17px;font-weight:600;">${name}</p>${detail}<p style="margin:16px 0 0;">${p.merged ? 'They shared their details again through your profile; we merged them into the existing contact.' : 'They shared their contact details through your profile.'} Add a note or a follow-up date while it's fresh.</p><p style="margin:20px 0 0;">${button(p.contactUrl, 'Open contact')}</p>`,
      'You get this email because someone shared their details through your NFSEE profile.',
    ),
    text: `${title}\n${p.detail ?? ''}\nOpen contact: ${p.contactUrl}`,
  };
}
