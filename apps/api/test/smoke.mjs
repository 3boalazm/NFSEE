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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
