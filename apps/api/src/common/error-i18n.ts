/**
 * Arabic versions of API error messages. The web app shows `message` as-is, so the API answers
 * in the visitor's language: the `nfsee_locale` cookie (forwarded by the web app on every call),
 * else Accept-Language. Admin endpoints stay English (the admin console is English-only).
 *
 * Messages not listed here fall back to English. Add new user-facing messages to EXACT or PATTERNS.
 */
import type { Request } from 'express';

export type ErrorLocale = 'en' | 'ar';

export function requestLocale(req: Pick<Request, 'headers'> & { cookies?: Record<string, string> }): ErrorLocale {
  const c = req.cookies?.['nfsee_locale'];
  if (c === 'ar' || c === 'en') return c;
  const al = String(req.headers['accept-language'] ?? '').toLowerCase();
  return al.startsWith('ar') ? 'ar' : 'en';
}

const EXACT: Record<string, string> = {
  // generic HTTP
  'Bad Request': 'الطلب غير صحيح',
  Unauthorized: 'لازم تسجّل الدخول الأول',
  Forbidden: 'مش مسموح لك تعمل ده',
  'Not Found': 'مش لاقيين اللي بتدور عليه',
  'Internal server error': 'حصلت مشكلة عندنا. جرّب تاني بعد شوية.',
  'Too many requests. Please slow down.': 'طلبات كتير ورا بعض. استنى شوية وجرّب تاني.',
  'Sign in required': 'لازم تسجّل الدخول الأول',
  'Account suspended': 'الحساب ده موقوف. تواصل مع الدعم.',

  // sign-in
  'Too many codes requested. Try again later.': 'طلبت أكواد كتير. جرّب تاني بعد شوية.',
  'Invalid code': 'الكود غلط',
  'Code expired. Request a new one.': 'الكود انتهت صلاحيته. اطلب كود جديد.',
  'Code already used': 'الكود ده اتستخدم قبل كده',
  'Email service unavailable. Please try again.': 'خدمة الإيميل مش متاحة دلوقتي. جرّب تاني.',
  'Email is not configured yet. Please try again later.': 'الإيميل لسه مش متظبط. جرّب تاني بعد شوية.',
  'Email could not be sent. Please try again.': 'مقدرناش نبعت الإيميل. جرّب تاني.',
  'Invalid email': 'الإيميل مش صحيح',

  // profiles
  'Profile not found': 'البروفايل مش موجود',
  'Profile not available': 'البروفايل ده مش متاح',
  'You already have a profile here': 'عندك بروفايل هنا بالفعل',
  'This link is taken': 'الرابط ده محجوز لحد تاني',
  'This link is invalid or taken': 'الرابط ده مش صالح أو محجوز',
  'Link may use a-z, 0-9 and dashes (3–40 chars)': 'الرابط يكون حروف إنجليزي صغيرة وأرقام وشرطة (-) بس، من 3 لـ 40 حرف',
  'Could not generate a unique link': 'مقدرناش نعمل رابط مميز. جرّب اسم تاني.',
  'Invalid phone number': 'رقم التليفون مش صحيح',
  'Invalid WhatsApp number': 'رقم الواتساب مش صحيح',
  'Use a JPG, PNG or WebP image': 'استخدم صورة JPG أو PNG أو WebP',
  'Image must be 4 MB or smaller': 'حجم الصورة لازم يكون 4 ميجا أو أقل',
  'No file uploaded': 'مفيش ملف اترفع',
  'File must be 4 MB or smaller': 'حجم الملف لازم يكون 4 ميجا أو أقل',
  'File too large': 'حجم الملف لازم يكون 4 ميجا أو أقل',
  'Use a PNG, JPG, WebP or PDF file': 'استخدم ملف PNG أو JPG أو WebP أو PDF',
  'Upload the logo file again': 'ارفع ملف اللوجو تاني',
  'The logo can no longer be changed because production has started. Contact support.': 'مينفعش تغيّر اللوجو بعد ما التصنيع بدأ. تواصل مع الدعم.',

  // cards
  'Card not found': 'الكارت مش موجود',
  'Invalid, expired or already used activation code': 'كود التفعيل غلط أو انتهت صلاحيته أو اتستخدم قبل كده',
  'Card is already claimed': 'الكارت ده متفعّل على حساب تاني',
  'Card already retired': 'الكارت ده اتوقف نهائيًا',
  'This card cannot be changed': 'مينفعش تعدّل الكارت ده',
  'This card cannot be assigned': 'مينفعش تربط الكارت ده',
  'Profile does not belong to this workspace': 'البروفايل ده مش تبع نفس الحساب',
  'Profile does not belong to this card’s workspace': 'البروفايل ده مش تبع نفس حساب الكارت',
  'Only your organization admin can change this card': 'أدمن الشركة بس هو اللي يقدر يعدّل الكارت ده',

  // contacts & exchange
  'Contact not found': 'جهة الاتصال مش موجودة',
  'Please add an email or a phone number': 'اكتب إيميل أو رقم تليفون',
  'Consent is required to share your details': 'لازم توافق على مشاركة بياناتك',

  // organizations
  'Organization not found': 'الشركة مش موجودة',
  'Not a member of this organization': 'انت مش عضو في الشركة دي',
  'Organization admin role required': 'لازم تكون أدمن في الشركة',
  'Member not found': 'العضو مش موجود',
  'Already a member': 'الشخص ده عضو بالفعل',
  'An organization needs at least one admin': 'لازم يفضل في الشركة أدمن واحد على الأقل',
  'This invite is invalid or has expired': 'الدعوة دي مش صالحة أو انتهت صلاحيتها',

  // orders
  'This payment method is not available': 'طريقة الدفع دي مش متاحة',
  'This card type is not available to order': 'النوع ده مش متاح للطلب دلوقتي',
  'This material is not available to order': 'الخامة دي مش متاحة للطلب دلوقتي',
  'Enter a valid phone number': 'اكتب رقم تليفون صحيح',
  'Could not place the order, please try again': 'مقدرناش نسجّل الطلب. جرّب تاني.',
  'Only orders that are not confirmed yet can be cancelled. Contact support.': 'تقدر تلغي الطلب بس قبل ما يتأكد. تواصل مع الدعم.',

  // privacy
  'This link is invalid or has expired. Please submit the request again.': 'الرابط ده مش صالح أو انتهت صلاحيته. ابعت الطلب تاني.',
};

/** Arabic names for fields that appear in validation messages. */
const FIELDS: Record<string, string> = {
  email: 'الإيميل',
  code: 'الكود',
  name: 'الاسم',
  displayName: 'الاسم',
  fullName: 'الاسم',
  jobTitle: 'المسمى الوظيفي',
  position: 'المسمى الوظيفي',
  company: 'الشركة',
  department: 'القسم',
  bio: 'النبذة',
  phone: 'رقم التليفون',
  website: 'الموقع',
  address: 'العنوان',
  mapUrl: 'رابط الخريطة',
  slug: 'الرابط',
  label: 'العنوان',
  url: 'الرابط',
  kind: 'النوع',
  tags: 'الوسوم',
  status: 'الحالة',
  followUpAt: 'موعد المتابعة',
  body: 'الملاحظة',
  note: 'الملاحظة',
  message: 'الرسالة',
  consent: 'الموافقة',
  role: 'الدور',
  locale: 'اللغة',
  brandColor: 'لون الهوية',
  accentColor: 'اللون الثانوي',
  contactEmail: 'إيميل التواصل',
  contactPhone: 'تليفون التواصل',
  quantity: 'العدد',
  cardType: 'نوع الكارت',
  materialId: 'الخامة',
  paymentMethod: 'طريقة الدفع',
  shipName: 'اسم المستلم',
  shipPhone: 'تليفون المستلم',
  shipCity: 'المدينة',
  shipAddress: 'العنوان',
  customerNote: 'الملاحظات',
  type: 'نوع الطلب',
  token: 'الرابط',
};

const field = (f: string) => FIELDS[f] ?? f;

const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  // dynamic messages thrown by our code
  [/^You can order up to (\d+) cards at once$/, (n) => `أقصى عدد في الطلب الواحد ${n} كارت`],
  [/^This invite was sent to (.+)\. Sign in with that email\.$/, (e) => `الدعوة دي اتبعتت لـ ${e}. سجّل الدخول بالإيميل ده.`],
  [/^Invalid URL for (.+)$/, (k) => `الرابط مش صحيح (${k})`],

  // class-validator defaults ("field: rule" so it reads right for any field's gender)
  [/^(?:each value in )?(\w+) must be longer than or equal to (\d+) characters$/, (f, n) => `${field(f)}: ${n} حروف على الأقل`],
  [/^(?:each value in )?(\w+) must be shorter than or equal to (\d+) characters$/, (f, n) => `${field(f)}: ${n} حرف بحد أقصى`],
  [/^(\w+) must be an email$/, (f) => `${field(f)}: اكتب إيميل صحيح`],
  [/^(\w+) should not be empty$/, (f) => `${field(f)}: مطلوب`],
  [/^(?:each value in )?(\w+) must be a string$/, (f) => `${field(f)}: لازم نص`],
  [/^(\w+) must be a boolean value$/, (f) => `${field(f)}: قيمة غير صحيحة`],
  [/^(\w+) must be an integer number$/, (f) => `${field(f)}: لازم رقم صحيح`],
  [/^(\w+) must be a number conforming to the specified constraints$/, (f) => `${field(f)}: لازم رقم`],
  [/^(\w+) must not be greater than (\d+)$/, (f, n) => `${field(f)}: الحد الأقصى ${n}`],
  [/^(\w+) must not be less than (\d+)$/, (f, n) => `${field(f)}: الحد الأدنى ${n}`],
  [/^(\w+) must be one of the following values: .+$/, (f) => `${field(f)}: اختار من الاختيارات المتاحة`],
  [/^(\w+) must be a valid enum value$/, (f) => `${field(f)}: اختار من الاختيارات المتاحة`],
  [/^(\w+) must be a valid ISO 8601 date string$/, (f) => `${field(f)}: اكتب تاريخ صحيح`],
  [/^(\w+) must be a URL address$/, (f) => `${field(f)}: اكتب رابط صحيح`],
  [/^(\w+) must be a hexadecimal color$/, (f) => `${field(f)}: اختار لون صحيح`],
  [/^(\w+) must be an array$/, (f) => `${field(f)}: لازم قائمة`],
  [/^(\w+) must contain no more than (\d+) elements$/, (f, n) => `${field(f)}: الحد الأقصى ${n}`],
  [/^(?:each value in )?(\w+) must match .+ regular expression$/, (f) => `${field(f)}: مش بالشكل المطلوب`],
  [/^property (\w+) should not exist$/, (f) => `الحقل ${f} مش مسموح بيه`],
];

export function translateMessage(msg: string, locale: ErrorLocale): string {
  if (locale !== 'ar') return msg;
  const exact = EXACT[msg];
  if (exact) return exact;
  for (const [re, fn] of PATTERNS) {
    const m = re.exec(msg);
    if (m) return fn(...m.slice(1));
  }
  return msg;
}

/** Translates the `message` of a Nest error body (string or string[]); other fields are kept. */
export function translateErrorBody(body: unknown, locale: ErrorLocale): unknown {
  if (locale !== 'ar' || typeof body !== 'object' || body === null) return body;
  const b = body as { message?: unknown };
  if (typeof b.message === 'string') return { ...b, message: translateMessage(b.message, locale) };
  if (Array.isArray(b.message)) {
    return { ...b, message: b.message.map((m) => (typeof m === 'string' ? translateMessage(m, locale) : m)) };
  }
  return body;
}
