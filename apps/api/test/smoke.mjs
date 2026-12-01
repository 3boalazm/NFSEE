/**
 * End-to-end smoke test against a running API (default http://localhost:4000).
 * Maps to MVP acceptance criteria (section 10). Requires the dev seed and OTP_DEV_LOG=true.
 *   node test/smoke.mjs
 */
import { readFileSync } from 'node:fs';

const API = process.env.API_URL ?? 'http://localhost:4000';
let passed = 0;
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`, detail ?? '');
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=smoke::${name} ${JSON.stringify(detail ?? '').slice(0, 300)}`);
  }
}

async function call(method, path, { body, token, headers = {} } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json, headers: res.headers };
}

async function login(email) {
  const r = await call('POST', '/auth/request-otp', { body: { email }, headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}` } });
  if (!r.body.devCode) throw new Error(`No devCode for ${email}: ${JSON.stringify(r.body)}`);
  const v = await call('POST', '/auth/verify-otp', { body: { email, code: r.body.devCode } });
  const cookie = v.headers.get('set-cookie') ?? '';
  const token = /nfsee_session=([^;]+)/.exec(cookie)?.[1];
  if (!token) throw new Error(`Login failed for ${email}: ${JSON.stringify(v.body)}`);
  return token;
}

const csv = readFileSync(new URL('../prisma/seed-cards.csv', import.meta.url), 'utf8').trim().split('\n').slice(1);
const unclaimed = csv.map((l) => l.split(',')).filter((r) => !r[4]); // personal (not org-allocated)
const orgCards = csv.map((l) => l.split(',')).filter((r) => r[4]);

console.log('Auth');
check('health', (await call('GET', '/health')).status === 200);
check('protected route requires session', (await call('GET', '/me')).status === 401);
const bad = await call('POST', '/auth/verify-otp', { body: { email: 'demo@nfsee.test', code: '000000' } });
check('wrong OTP rejected', bad.status === 400);
const demo = await login('demo@nfsee.test');
const sara = await login('sara@acme.test');
const admin = await login('admin@nfsee.test');
const me = await call('GET', '/me', { token: demo });
check('GET /me', me.status === 200 && me.body.email === 'demo@nfsee.test');

console.log('Public profile');
const pub = await call('GET', '/public/profiles/mustafa');
check('public profile works without account', pub.status === 200 && pub.body.displayName === 'Mustafa Aboalazm');
check('draft/unknown profile is 404', (await call('GET', '/public/profiles/does-not-exist')).status === 404);
const vcf = await call('GET', '/public/profiles/mustafa/vcf?s=nfc');
check('vCard download', vcf.status === 200 && String(vcf.body).startsWith('BEGIN:VCARD'));

console.log('Card activation');
const [serial, code] = unclaimed[0];
const claim = await call('POST', '/cards/claim', { token: demo, body: { code } });
check('claim card with one-time code', claim.status === 201 && claim.body.status === 'ACTIVE', claim.body);
const reuse = await call('POST', '/cards/claim', { token: sara, body: { code } });
check('activation code cannot be reused', reuse.status === 400, reuse.body);
const token = claim.body.nfcUrl?.split('/c/')[1];

console.log('Routing & suspension');
const vid = 'smoketestvisitor01';
const nfc = await call('GET', `/public/cards/${token}/resolve`, { headers: { 'x-visitor-id': vid } });
check('NFC URL resolves to profile', nfc.body.status === 'OK' && nfc.body.slug === 'mustafa', nfc.body);
const qr = await call('GET', `/public/cards/${token}/resolve?s=qr`, { headers: { 'x-visitor-id': vid } });
check('QR fallback resolves to same identity', qr.body.slug === nfc.body.slug);
const editName = await call('PATCH', `/profiles/${claim.body.activeProfile.id}`, { token: demo, body: { jobTitle: 'Founder & Designer' } });
const afterEdit = await call('GET', '/public/profiles/mustafa');
check('profile edits show without re-encoding card', editName.status === 200 && afterEdit.body.jobTitle === 'Founder & Designer');
await call('PATCH', `/profiles/${claim.body.activeProfile.id}`, { token: demo, body: { jobTitle: 'Product & Brand Designer' } });
await call('POST', `/cards/${claim.body.id}/suspend`, { token: demo });
const suspended = await call('GET', `/public/cards/${token}/resolve`);
check('suspended card does not route to profile', suspended.body.status === 'INACTIVE', suspended.body);
await call('POST', `/cards/${claim.body.id}/reactivate`, { token: demo });
check('reactivated card routes again', (await call('GET', `/public/cards/${token}/resolve`)).body.status === 'OK');
check('other users cannot see the card', (await call('GET', `/cards/${claim.body.id}`, { token: sara })).status === 404);

console.log('Contact exchange');
const ex = await call('POST', '/public/contact-exchanges', {
  headers: { 'x-visitor-id': vid },
  body: { slug: 'mustafa', source: 'nfc', fullName: 'Smoke Tester', email: 'Smoke@Test.example', company: 'QA Co', consent: true },
});
check('exchange without account', ex.status === 201 && ex.body.ok, ex.body);
const noConsent = await call('POST', '/public/contact-exchanges', {
  body: { slug: 'mustafa', fullName: 'No Consent', email: 'x@y.example', consent: false },
});
check('exchange requires explicit consent', noConsent.status === 400);
const dup = await call('POST', '/public/contact-exchanges', {
  headers: { 'x-visitor-id': vid },
  body: { slug: 'mustafa', source: 'qr', fullName: 'Smoke Tester', email: 'smoke@test.example', phone: '01011112222', consent: true },
});
check('duplicate detected by normalized email', dup.body.merged === true, dup.body);

console.log('CRM');
const list = await call('GET', '/contacts?q=smoke', { token: demo });
check('search finds exchanged contact', list.body.total === 1, list.body);
const contactId = list.body.items[0]?.id;
const detail = await call('GET', `/contacts/${contactId}`, { token: demo });
const exch = detail.body.exchanges?.[0];
check('consent recorded with timestamp & policy version', !!exch?.consent?.grantedAt && !!exch?.consent?.policyVersion);
check('exchange attributed to card via visitor', detail.body.exchanges.some((e) => e.card?.serial === serial), detail.body.exchanges);
const upd = await call('PATCH', `/contacts/${contactId}`, {
  token: demo,
  body: { status: 'QUALIFIED', tags: ['VIP', 'smoke'], followUpAt: new Date(Date.now() + 86400000).toISOString() },
});
check('update status/tags/follow-up', upd.status === 200 && upd.body.status === 'QUALIFIED' && upd.body.tags.includes('vip'));
const note = await call('POST', `/contacts/${contactId}/activities`, { token: demo, body: { body: 'Called, sending proposal.' } });
check('add note', note.status === 201);
check('activity log records changes', (await call('GET', `/contacts/${contactId}`, { token: demo })).body.activities.length >= 4);
check('other user cannot read contact', (await call('GET', `/contacts/${contactId}`, { token: sara })).status === 404);
const exp = await call('GET', '/contacts/export', { token: demo });
check('CSV export', exp.status === 200 && String(exp.body).includes('Smoke Tester'));
const notif = await call('GET', '/notifications', { token: demo });
check('owner notified of new contact', notif.body.items.some((n) => n.title.includes('Smoke Tester')));

console.log('Analytics');
const ov = await call('GET', '/analytics/overview', { token: demo });
check('analytics separates NFC opens and QR opens', ov.body.totals.nfcOpens > 0 && ov.body.totals.qrOpens > 0, ov.body.totals);
check('exchanges counted separately from views', ov.body.totals.exchanges >= 2 && typeof ov.body.totals.profileViews === 'number');

console.log('Team & permissions');
const orgs = await call('GET', '/organizations', { token: demo });
const orgId = orgs.body[0]?.organization?.id;
check('admin sees team analytics', (await call('GET', `/analytics/team?organizationId=${orgId}`, { token: demo })).status === 200);
check('member cannot see team analytics', (await call('GET', `/analytics/team?organizationId=${orgId}`, { token: sara })).status === 403);
check('member cannot list org members', (await call('GET', `/organizations/${orgId}/members`, { token: sara })).status === 403);
check('member cannot read org contacts', (await call('GET', `/contacts?scope=org&organizationId=${orgId}`, { token: sara })).status === 403);
const orgEx = await call('POST', '/public/contact-exchanges', {
  body: { slug: 'sara-acme', fullName: 'Org Lead', email: 'lead@org.example', consent: true, locale: 'ar' },
});
check('exchange on org profile', orgEx.status === 201);
const orgContacts = await call('GET', `/contacts?scope=org&organizationId=${orgId}`, { token: demo });
check('org-owned contacts visible to org admin', orgContacts.body.items?.some((c) => c.fullName === 'Org Lead'), orgContacts.body);
check('personal contacts NOT visible to org admin view', !orgContacts.body.items?.some((c) => c.fullName === 'Smoke Tester'));
const orgClaim = await call('POST', `/organizations/${orgId}/cards/claim`, { token: demo, body: { code: orgCards[0][1] } });
check('org admin claims org-allocated card', orgClaim.status === 201 && orgClaim.body.status === 'PENDING_ACTIVATION', orgClaim.body);
const sp = (await call('GET', `/organizations/${orgId}/profiles`, { token: demo })).body.find((p) => p.slug === 'sara-acme');
const assign = await call('POST', `/cards/${orgClaim.body.id}/assign`, { token: demo, body: { profileId: sp.id } });
check('assign org card to member profile', assign.body.status === 'ACTIVE' && assign.body.owner?.email === 'sara@acme.test', assign.body);
check('member cannot reassign org card', (await call('POST', `/cards/${orgClaim.body.id}/unassign`, { token: sara })).status === 403);
const personalOnOrg = await call('POST', '/cards/claim', { token: sara, body: { code: orgCards[1][1] } });
check('org-allocated card cannot be claimed personally', personalOnOrg.status === 400);

console.log('Platform admin');
check('non-admin blocked from /admin', (await call('GET', '/admin/overview', { token: demo })).status === 403);
const batch = await call('POST', '/admin/card-batches', { token: admin, body: { name: 'Smoke batch', quantity: 3 } });
check('admin creates inventory batch with codes', batch.status === 201 && batch.body.cards.length === 3 && !!batch.body.cards[0].activationCode);
const logs = await call('GET', '/admin/audit-logs?action=card.', { token: admin });
check('audit log records card lifecycle', logs.body.items.some((l) => l.action === 'card.suspend') && logs.body.items.some((l) => l.action === 'card.claim'));


console.log('Follow-up reminders & retention');
const stamp = Date.now();
const fu = await call('POST', '/contacts', { token: demo, body: { fullName: `Reminder ${stamp}`, email: `rem${stamp}@smoke.test`, followUpAt: new Date().toISOString() } });
check('contact with follow-up today created', fu.status === 201, fu.body);
const cron1 = await call('GET', '/cron/daily');
check('daily job runs (dev: no secret needed)', cron1.status === 200 && cron1.body.followUps.contacts >= 1, cron1.body);
const cron2 = await call('GET', '/cron/daily');
check('reminder is sent once per follow-up date', cron2.body.followUps.contacts === 0, cron2.body.followUps);
const notifs = await call('GET', '/notifications', { token: demo });
check('in-app follow-up notification', notifs.body.items.some((n) => n.type === 'contact.follow_up'));
await call('PATCH', `/contacts/${fu.body.id}`, { token: demo, body: { followUpAt: new Date(Date.now() - 3600_000).toISOString() } });
check('changing the date re-arms the reminder', (await call('POST', '/admin/jobs/follow-ups/run', { token: admin })).body.contacts >= 1);
check('retention job reports counts', typeof (await call('POST', '/admin/jobs/retention/run', { token: admin })).body.analyticsEventsDeleted === 'number' && typeof (await call('POST', '/admin/jobs/retention/run', { token: admin })).body.rateLimitWindowsDeleted === 'number');
check('non-admin cannot run jobs', (await call('POST', '/admin/jobs/retention/run', { token: demo })).status === 403);
const prefs = await call('PATCH', '/me', { token: demo, body: { emailFollowUps: false } });
check('email preferences can be turned off', prefs.body.emailFollowUps === false, prefs.body);
await call('PATCH', '/me', { token: demo, body: { emailFollowUps: true } });

console.log('Privacy requests');
const subject = `gone${stamp}@smoke.test`;
await call('POST', '/contacts', { token: demo, body: { fullName: 'To Be Deleted', email: subject } });
await call('POST', '/contacts', { token: sara, body: { fullName: 'To Be Deleted', email: subject.toUpperCase() } });
const pr = await call('POST', '/public/privacy-requests', { body: { type: 'DELETE', email: subject }, headers: { 'x-forwarded-for': `10.9.${stamp % 250}.1` } });
check('privacy request accepted', pr.status === 201 && !!pr.body.devVerifyUrl, pr.body);
const reqs = await call('GET', '/admin/privacy-requests', { token: admin });
const prRow = reqs.body.find((r) => r.email === subject);
check('admin sees the request as unverified', prRow && !prRow.verifiedAt);
check('cannot fulfil before email is confirmed', (await call('POST', `/admin/privacy-requests/${prRow.id}/fulfil`, { token: admin, body: {} })).status === 400);
const verifyToken = new URL(pr.body.devVerifyUrl).searchParams.get('token');
check('verification link works', (await call('POST', '/public/privacy-requests/verify', { body: { token: verifyToken } })).status === 200);
check('verification link is single use', (await call('POST', '/public/privacy-requests/verify', { body: { token: verifyToken } })).status === 400);
const prev = await call('GET', `/admin/privacy-requests/${prRow.id}/preview`, { token: admin });
check('preview lists matches across accounts', prev.body.contacts?.length === 2, prev.body);
const done = await call('POST', `/admin/privacy-requests/${prRow.id}/fulfil`, { token: admin, body: { note: 'smoke' } });
check('fulfil deletes matching contacts', done.status === 200 && done.body.resolution?.contacts === 2, done.body);
check('contact is gone from the owner CRM', (await call('GET', `/contacts?q=${encodeURIComponent(subject)}`, { token: demo })).body.total === 0);

console.log('Card orders');
const catalog = await call('GET', '/orders/catalog', { token: demo });
check('catalog has prices and cash on delivery', catalog.body.materials?.length >= 1 && catalog.body.paymentMethods.some((m) => m.method === 'CASH_ON_DELIVERY'), catalog.body);
const orderBody = { materialId: catalog.body.materials[0].id, quantity: 2, paymentMethod: 'CASH_ON_DELIVERY', shipName: 'Demo User', shipPhone: '01012345678', shipCity: 'Cairo', shipAddress: '1 Tahrir Square, Downtown' };
const order = await call('POST', '/orders', { token: demo, body: orderBody });
check('customer places an order', order.status === 201 && order.body.number?.startsWith('ORD-') && order.body.total === catalog.body.materials[0].unitPrice * 2 + catalog.body.shipping && order.body.materialName?.en, order.body);
check('older clients can still order by card type', (await call('POST', '/orders', { token: demo, body: { ...orderBody, materialId: undefined, cardType: 'PVC_STANDARD' }, headers: { 'x-forwarded-for': '10.21.0.1' } })).status === 201);
check('order phone normalized', order.body.shipPhone === '+201012345678');
check('unavailable payment method rejected', (await call('POST', '/orders', { token: demo, body: { ...orderBody, paymentMethod: 'ONLINE' } })).status === 400);
const sMe = await call('GET', '/me', { token: sara });
const saraOrg = sMe.body.memberships?.[0]?.organization?.id;
check('member cannot order for an org they do not administer', (await call('POST', '/orders', { token: sara, body: { ...orderBody, organizationId: saraOrg } })).status === 403);
check('other users cannot see the order', (await call('GET', `/orders/${order.body.id}`, { token: sara })).status === 404);
check('cannot ship before confirming', (await call('PATCH', `/admin/orders/${order.body.id}`, { token: admin, body: { status: 'SHIPPED' } })).status === 400);
check('admin confirms', (await call('PATCH', `/admin/orders/${order.body.id}`, { token: admin, body: { status: 'CONFIRMED' } })).body.status === 'CONFIRMED');
check('customer can no longer cancel a confirmed order', (await call('POST', `/orders/${order.body.id}/cancel`, { token: demo })).status === 400);
await call('POST', '/admin/card-batches', { token: admin, body: { name: 'Order stock', quantity: 2, materialId: orderBody.materialId } });
const alloc = await call('POST', `/admin/orders/${order.body.id}/allocate`, { token: admin, body: {} });
check('admin allocates cards from inventory', alloc.status === 200 && alloc.body.allocated.length === 2 && alloc.body.remaining === 0, alloc.body);
const csvRes = await call('GET', `/admin/orders/${order.body.id}/encoding.csv`, { token: admin });
check('encoding sheet for the order', csvRes.status === 200 && String(csvRes.body).trim().split('\n').length === 3, csvRes.body);
await call('PATCH', `/admin/orders/${order.body.id}`, { token: admin, body: { status: 'IN_PRODUCTION' } });
await call('PATCH', `/admin/orders/${order.body.id}`, { token: admin, body: { status: 'SHIPPED', carrier: 'Bosta', trackingRef: 'BX123' } });
const delivered = await call('PATCH', `/admin/orders/${order.body.id}`, { token: admin, body: { status: 'DELIVERED' } });
check('delivered cash-on-delivery order is marked paid', delivered.body.status === 'DELIVERED' && delivered.body.paymentStatus === 'PAID', delivered.body);
const order2 = await call('POST', '/orders', { token: demo, body: orderBody });
const cancelled = await call('POST', `/orders/${order2.body.id}/cancel`, { token: demo });
check('customer cancels a pending order', cancelled.body.status === 'CANCELLED', cancelled.body);
const mine = await call('GET', '/orders', { token: demo });
check('my orders lists both', mine.body.filter((o) => [order.body.id, order2.body.id].includes(o.id)).length === 2);
check('customer order view hides the admin note', !('adminNote' in order.body) && !('adminNote' in (await call('GET', `/orders/${order.body.id}`, { token: demo })).body));


console.log('Order settings (admin)');
const original = await call('GET', '/admin/settings/orders', { token: admin });
check('admin reads order settings', original.status === 200 && original.body.materials?.length >= 1, original.body);
check('non-admin cannot read settings', (await call('GET', '/admin/settings/orders', { token: demo })).status === 403);
const badSettings = await call('PUT', '/admin/settings/orders', {
  token: admin,
  body: { ...original.body, paymentMethods: { ...original.body.paymentMethods, INSTAPAY: { enabled: true, instructionsEn: '', instructionsAr: '' } } },
});
check('enabling InstaPay without details is rejected', badSettings.status === 400 && JSON.stringify(badSettings.body.message).includes('InstaPay'), badSettings.body);
const changed = {
  ...original.body,
  materials: [
    ...original.body.materials.map((m) => (m.id === orderBody.materialId ? { ...m, unitPrice: 41000 } : { ...m, enabled: false })),
    { id: 'smoke-wood', nameEn: 'Wood', nameAr: 'خشب', unitPrice: 55000, imageUrl: 'https://example.public.blob.vercel-storage.com/images/wood.webp', enabled: true },
  ],
  freeShippingFromQty: 3,
  paymentMethods: { ...original.body.paymentMethods, INSTAPAY: { enabled: true, instructionsEn: 'Send to test@instapay', instructionsAr: '' } },
};
check('admin saves new prices and methods', (await call('PUT', '/admin/settings/orders', { token: admin, body: changed })).status === 200);
const cat2 = await call('GET', '/orders/catalog', { token: demo });
check('catalog reflects the new settings', cat2.body.materials.length === 2 && cat2.body.materials[0].unitPrice === 41000 && cat2.body.materials[1].imageUrl?.includes('wood.webp') && cat2.body.paymentMethods.some((m) => m.method === 'INSTAPAY' && m.instructions === 'Send to test@instapay'), cat2.body);
const disabledId = original.body.materials.find((m) => m.id !== orderBody.materialId)?.id;
const wood = await call('POST', '/orders', { token: demo, body: { ...orderBody, materialId: 'smoke-wood' }, headers: { 'x-forwarded-for': '10.22.0.1' } });
check('a new material can be ordered and is copied onto the order', wood.status === 201 && wood.body.materialName?.en === 'Wood' && wood.body.unitPrice === 55000, wood.body);
check('disabled material cannot be ordered', (await call('POST', '/orders', { token: demo, body: { ...orderBody, materialId: disabledId }, headers: { 'x-forwarded-for': '10.20.0.1' } })).status === 400);
const freeShip = await call('POST', '/orders', { token: demo, body: { ...orderBody, quantity: 3, paymentMethod: 'INSTAPAY' }, headers: { 'x-forwarded-for': '10.20.0.1' } });
check('new order uses new price, free shipping and InstaPay instructions', freeShip.status === 201 && freeShip.body.unitPrice === 41000 && freeShip.body.shipping === 0 && freeShip.body.paymentInstructions?.includes('test@instapay'), freeShip.body);
check('existing orders keep their original price', (await call('GET', `/orders/${order.body.id}`, { token: demo })).body.unitPrice === order.body.unitPrice);
await call('POST', `/orders/${freeShip.body.id}/cancel`, { token: demo });
const woodBatch = await call('POST', '/admin/card-batches', { token: admin, body: { name: 'Wood run', quantity: 2, materialId: 'smoke-wood' } });
check('inventory batch is created for a material', woodBatch.status === 201 && woodBatch.body.batch.materialId === 'smoke-wood' && woodBatch.body.batch.materialName?.ar === 'خشب', woodBatch.body.batch);
const stockRows = await call('GET', '/admin/inventory/stock', { token: admin });
check('stock is counted per material', stockRows.body.find((r) => r.materialId === 'smoke-wood')?.available === 2, stockRows.body);
await call('PATCH', `/admin/orders/${wood.body.id}`, { token: admin, body: { status: 'CONFIRMED' } });
const woodAlloc = await call('POST', `/admin/orders/${wood.body.id}/allocate`, { token: admin, body: {} });
check('orders are filled only from their material stock', woodAlloc.status === 200 && woodAlloc.body.allocated.length === 2, woodAlloc.body);
const pvcSerial = (await call('GET', `/admin/cards?status=UNASSIGNED&materialId=${orderBody.materialId}`, { token: admin })).body.items.find((c) => !c.orderId)?.serial;
const order3 = await call('POST', '/orders', { token: demo, body: { ...orderBody, materialId: 'smoke-wood', quantity: 1 }, headers: { 'x-forwarded-for': '10.24.0.1' } });
await call('PATCH', `/admin/orders/${order3.body.id}`, { token: admin, body: { status: 'CONFIRMED' } });
check('a card of another material cannot be allocated', pvcSerial && (await call('POST', `/admin/orders/${order3.body.id}/allocate`, { token: admin, body: { serials: [pvcSerial] } })).status === 400);
await call('PATCH', `/admin/orders/${order3.body.id}`, { token: admin, body: { status: 'CANCELLED' } });
const removeWood = await call('PUT', '/admin/settings/orders', { token: admin, body: original.body });
check('a material with stock or open orders cannot be removed', removeWood.status === 400 && JSON.stringify(removeWood.body.message).includes('Turn it off'), removeWood.body);
await call('PATCH', `/admin/orders/${wood.body.id}`, { token: admin, body: { status: 'CANCELLED' } });
const restore = { ...original.body, materials: [...original.body.materials, { ...changed.materials.at(-1), enabled: false }] };
check('settings restored (wood turned off, kept for its stock)', (await call('PUT', '/admin/settings/orders', { token: admin, body: restore })).status === 200);



console.log('Batch made for one order');
const custom = await call('POST', '/orders', { token: demo, body: { ...orderBody, quantity: 3 }, headers: { 'x-forwarded-for': '10.25.0.1' } });
check('batch for an unconfirmed order is refused', (await call('POST', `/admin/orders/${custom.body.id}/batch`, { token: admin, body: {} })).status === 400);
await call('PATCH', `/admin/orders/${custom.body.id}`, { token: admin, body: { status: 'CONFIRMED' } });
check('non-admin cannot make a batch', (await call('POST', `/admin/orders/${custom.body.id}/batch`, { token: demo, body: {} })).status === 403);
const ob = await call('POST', `/admin/orders/${custom.body.id}/batch`, { token: admin, body: { chip: 'NTAG216', notes: 'Acme logo' } });
check('batch for the order creates exactly the missing cards with codes', ob.status === 201 && ob.body.cards.length === 3 && ob.body.cards.every((c) => c.activationCode && c.nfcUrl) && ob.body.batch.orderId === custom.body.id, ob.body);
const customDetail = await call('GET', `/admin/orders/${custom.body.id}`, { token: admin });
check('its cards are reserved to the order', customDetail.body.cards.length === 3 && customDetail.body.dedicatedCards === 3, customDetail.body);
check('a second batch is refused once all cards are allocated', (await call('POST', `/admin/orders/${custom.body.id}/batch`, { token: admin, body: {} })).status === 400);
check('batch list shows which order it was made for', (await call('GET', '/admin/card-batches', { token: admin })).body.some((b) => b.id === ob.body.batch.id && b.order?.number === custom.body.number));
check('a card made for the order cannot be released to general stock', (await call('POST', `/admin/orders/${custom.body.id}/cards/${customDetail.body.cards[0].id}/release`, { token: admin })).status === 400);
await call('PATCH', `/admin/orders/${custom.body.id}`, { token: admin, body: { status: 'CANCELLED' } });
const retired = await call('GET', `/admin/cards?batchId=${ob.body.batch.id}&status=RETIRED`, { token: admin });
check('cancelling the order retires its custom cards instead of restocking them', retired.body.total === 3, retired.body);
check('a retired custom card cannot be activated', (await call('POST', '/cards/claim', { token: sara, body: { code: ob.body.cards[0].activationCode } })).status === 400);


console.log('Logo with the order');
async function uploadDesignFile(bytes, filename, type, token) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), filename);
  const res = await fetch(API + '/uploads/design', { method: 'POST', body: form, headers: { authorization: `Bearer ${token}`, cookie: 'nfsee_locale=ar' } });
  return { status: res.status, body: await res.json() };
}
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const png = await uploadDesignFile(PNG_1PX, 'شعار الشركة.png', 'image/png', demo);
check('customer uploads a PNG logo (Arabic file name kept)', png.status === 201 && png.body.type === 'image/png' && png.body.name === 'شعار الشركة.png' && !!png.body.url, png.body);
const pdf = await uploadDesignFile(Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'), 'logo.pdf', 'application/pdf', demo);
check('PDF logos are accepted', pdf.status === 201 && pdf.body.type === 'application/pdf', pdf.body);
const svg = await uploadDesignFile(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg', 'image/svg+xml', demo);
check('SVG and other files are refused, in Arabic', svg.status === 400 && /[؀-ۿ]/.test(svg.body.message), svg.body);
check('foreign logo URLs are refused', (await call('POST', '/orders', { token: demo, body: { ...orderBody, logoUrl: 'https://evil.example/x.png' }, headers: { 'x-forwarded-for': '10.26.0.1' } })).status === 400);
const withLogo = await call('POST', '/orders', {
  token: demo,
  body: { ...orderBody, logoUrl: png.body.url, logoName: png.body.name, logoType: png.body.type },
  headers: { 'x-forwarded-for': '10.26.0.2' },
});
check('order is placed with the logo', withLogo.status === 201 && withLogo.body.logoUrl === png.body.url && withLogo.body.logoName === 'شعار الشركة.png', withLogo.body);
check('admin sees the logo on the order', (await call('GET', `/admin/orders/${withLogo.body.id}`, { token: admin })).body.logoUrl === png.body.url);
const swapped = await call('PUT', `/orders/${withLogo.body.id}/logo`, { token: demo, body: { logoUrl: pdf.body.url, logoName: 'logo.pdf', logoType: 'application/pdf' } });
check('customer replaces the logo before production', swapped.status === 200 && swapped.body.logoType === 'application/pdf', swapped.body);
check('other users cannot change it', (await call('PUT', `/orders/${withLogo.body.id}/logo`, { token: sara, body: { logoUrl: null } })).status === 404);
await call('PATCH', `/admin/orders/${withLogo.body.id}`, { token: admin, body: { status: 'CONFIRMED' } });
await call('PATCH', `/admin/orders/${withLogo.body.id}`, { token: admin, body: { status: 'IN_PRODUCTION' } });
const locked = await call('PUT', `/orders/${withLogo.body.id}/logo`, { token: demo, body: { logoUrl: null }, headers: { cookie: 'nfsee_locale=ar' } });
check('logo is locked once production starts', locked.status === 400 && /[؀-ۿ]/.test(locked.body.message), locked.body);
await call('PATCH', `/admin/orders/${withLogo.body.id}`, { token: admin, body: { status: 'CANCELLED' } });

console.log('Arabic error messages');
const arCookie = { cookie: 'nfsee_locale=ar' };
const badCodeAr = await call('POST', '/auth/verify-otp', { body: { email: 'demo@nfsee.test', code: '000000' }, headers: arCookie });
check('sign-in error in Arabic for Arabic visitors', /[؀-ۿ]/.test(String(badCodeAr.body.message)), badCodeAr.body);
const badOrderAr = await call('POST', '/orders', { token: demo, body: { ...orderBody, shipName: 'A', shipAddress: 'x' }, headers: { ...arCookie, 'x-forwarded-for': '10.23.0.1' } });
check('validation errors in Arabic', badOrderAr.status === 400 && badOrderAr.body.message.some((m) => m.startsWith('اسم المستلم')), badOrderAr.body);
const notFoundAr = await call('GET', '/orders/does-not-exist', { token: demo, headers: { 'accept-language': 'ar-EG,ar;q=0.9' } });
check('Accept-Language ar also works', notFoundAr.status === 404 && /[؀-ۿ]/.test(notFoundAr.body.message), notFoundAr.body);
const badOrderEn = await call('POST', '/orders', { token: demo, body: { ...orderBody, shipName: 'A' }, headers: { cookie: 'nfsee_locale=en', 'x-forwarded-for': '10.23.0.2' } });
check('English stays English', badOrderEn.body.message.some((m) => m.startsWith('shipName')), badOrderEn.body);
const adminAr = await call('PUT', '/admin/settings/orders', { token: admin, body: {}, headers: arCookie });
check('admin console errors stay English', adminAr.status === 400 && !/[؀-ۿ]/.test(JSON.stringify(adminAr.body.message)), adminAr.body);

console.log('Error monitoring');
const rep = await call('POST', '/public/errors', { body: { source: 'web', message: `Smoke error ${stamp % 7}`, route: '/p/x' } });
check('web error report accepted', rep.status === 202);
await new Promise((r) => setTimeout(r, 300));
const errs = await call('GET', '/admin/errors', { token: admin });
check('admin sees grouped errors', errs.status === 200 && errs.body.items.some((e) => e.source === 'web'), errs.body);
check('non-admin cannot read errors', (await call('GET', '/admin/errors', { token: demo })).status === 403);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
