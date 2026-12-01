/**
 * Dev seed. Sign in with OTP (codes are printed in the API console and returned
 * as `devCode` in development) using these accounts:
 *   admin@nfsee.test  — platform admin (inventory, users, audit)
 *   demo@nfsee.test   — individual user with a published profile + active card,
 *                       also admin of "Acme Group"
 *   sara@acme.test    — member of Acme Group
 * Unclaimed inventory + activation codes are written to prisma/seed-cards.csv.
 */
import { writeFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type EventType, type TrafficSource } from '../src/generated/prisma/client.js';
import {
  activationCodeHash,
  newActivationCode,
  newCardToken,
  visitorHash,
} from '../src/common/crypto.js';
import { config } from '../src/config.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
const yearAhead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

async function makeCard(serial: string, opts: { organizationId?: string } = {}) {
  const token = newCardToken();
  const code = newActivationCode();
  const card = await prisma.card.create({
    data: {
      serial,
      token,
      materialId: 'pvc',
      organizationId: opts.organizationId,
      activationCode: { create: { codeHash: activationCodeHash(code), expiresAt: yearAhead } },
    },
  });
  return { card, code };
}

async function activate(cardId: string, profileId: string, ownerUserId: string, actorId: string, organizationId?: string) {
  await prisma.activationCode.update({ where: { cardId }, data: { consumedAt: new Date(), consumedById: actorId } });
  await prisma.card.update({
    where: { id: cardId },
    data: { ownerUserId, organizationId, activeProfileId: profileId, status: 'ACTIVE', activatedAt: new Date() },
  });
  await prisma.cardAssignment.create({ data: { cardId, profileId, assignedById: actorId, reason: 'seed' } });
}

async function main() {
  if (await prisma.user.findUnique({ where: { email: 'demo@nfsee.test' } })) {
    console.log('Seed data already present — skipping. Reset with: npx prisma migrate reset');
    return;
  }

  const admin = await prisma.user.create({
    data: { email: 'admin@nfsee.test', name: 'Platform Admin', isPlatformAdmin: true },
  });
  const demo = await prisma.user.create({ data: { email: 'demo@nfsee.test', name: 'Mustafa Aboalazm' } });
  const sara = await prisma.user.create({ data: { email: 'sara@acme.test', name: 'Sara Hassan', locale: 'ar' } });

  // ── Individual profile ────────────────────────────────────
  const profile = await prisma.profile.create({
    data: {
      userId: demo.id,
      slug: 'mustafa',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      displayName: 'Mustafa Aboalazm',
      jobTitle: 'Product & Brand Designer',
      company: 'Code & Canvas',
      bio: 'Building digital products, brand identities and scalable design systems.',
      phone: '+20 100 000 0000',
      email: 'hello@codeandcanvas.test',
      website: 'https://codeandcanvas.test',
      address: 'Cairo, Egypt',
      theme: { preset: 'midnight', primary: '#6366F1', font: 'inter', buttonStyle: 'rounded' },
      sectionOrder: ['actions', 'about', 'contact', 'links', 'location'],
      links: {
        create: [
          { kind: 'WHATSAPP', url: 'https://wa.me/201000000000', isCta: true, position: 0 },
          { kind: 'EMAIL', url: 'mailto:hello@codeandcanvas.test', isCta: true, position: 1 },
          { kind: 'BOOKING', label: 'Book a meeting', url: 'https://cal.com/demo', isCta: true, position: 2 },
          { kind: 'LINKEDIN', url: 'https://www.linkedin.com/in/demo', position: 3 },
          { kind: 'INSTAGRAM', url: 'https://www.instagram.com/demo', position: 4 },
          { kind: 'BEHANCE', url: 'https://www.behance.net/demo', position: 5 },
        ],
      },
    },
  });

  // ── Organization ──────────────────────────────────────────
  const org = await prisma.organization.create({
    data: {
      name: 'Acme Group',
      slug: 'acme-group',
      brandColor: '#0F766E',
      accentColor: '#F59E0B',
      contactEmail: 'info@acme.test',
      website: 'https://acme.test',
      contactOwnership: 'ORGANIZATION',
      memberships: {
        create: [
          { userId: demo.id, role: 'ADMIN' },
          { userId: sara.id, role: 'MEMBER' },
        ],
      },
    },
  });
  const saraProfile = await prisma.profile.create({
    data: {
      userId: sara.id,
      organizationId: org.id,
      slug: 'sara-acme',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      displayName: 'Sara Hassan',
      jobTitle: 'Sales Manager',
      company: 'Acme Group',
      department: 'Sales',
      email: 'sara@acme.test',
      phone: '+20 111 222 3333',
      locale: 'ar',
      bio: 'أساعد الشركات على اختيار الحلول المناسبة لنمو أعمالها.',
      theme: { preset: 'brand' },
      links: {
        create: [
          { kind: 'WHATSAPP', url: 'https://wa.me/201112223333', isCta: true, position: 0 },
          { kind: 'CALL', url: 'tel:+201112223333', isCta: true, position: 1 },
          { kind: 'LINKEDIN', url: 'https://www.linkedin.com/in/sara-demo', position: 2 },
        ],
      },
    },
  });

  // ── Inventory ─────────────────────────────────────────────
  const batch = await prisma.cardBatch.create({ data: { name: 'Pilot batch #1', quantity: 14, chipType: 'NTAG215', materialId: 'pvc', materialName: { en: 'PVC card', ar: 'كارت PVC' } } });
  const rows: string[][] = [];
  const cards = [];
  for (let i = 1; i <= 14; i++) {
    const serial = `NF-${String(i).padStart(6, '0')}`;
    const made = await makeCard(serial, { organizationId: i >= 11 ? org.id : undefined });
    await prisma.card.update({ where: { id: made.card.id }, data: { batchId: batch.id } });
    cards.push(made);
  }
  await activate(cards[0].card.id, profile.id, demo.id, demo.id);
  await activate(cards[10].card.id, saraProfile.id, sara.id, demo.id, org.id);

  for (const [i, c] of cards.entries()) {
    if (i === 0 || i === 10) continue;
    rows.push([
      c.card.serial,
      c.code,
      `${config.publicWebUrl}/c/${c.card.token}`,
      `${config.publicWebUrl}/c/${c.card.token}?s=qr`,
      c.card.organizationId ? 'Acme Group' : '',
    ]);
  }
  writeFileSync(
    new URL('./seed-cards.csv', import.meta.url),
    ['serial,activation_code,nfc_url,qr_url,allocated_to', ...rows.map((r) => r.join(','))].join('\n') + '\n',
  );

  // ── Contacts & activity ───────────────────────────────────
  const people = [
    ['Ahmed Mohamed', 'ABC Group', 'Procurement Manager', 'ahmed@abc.test', 'QUALIFIED', 'NFC_EXCHANGE', 2],
    ['Nour El-Din', 'Delta Labs', 'CTO', 'nour@delta.test', 'FOLLOW_UP', 'QR_EXCHANGE', 0],
    ['Laila Samir', 'Orbit Studio', 'Founder', 'laila@orbit.test', 'NEW', 'NFC_EXCHANGE', null],
    ['Omar Farouk', 'Nile Ventures', 'Partner', 'omar@nile.test', 'CONTACTED', 'LINK_EXCHANGE', 5],
    ['Mona Adel', 'Sky Retail', 'Marketing Lead', 'mona@sky.test', 'NEW', 'NFC_EXCHANGE', null],
  ] as const;
  for (const [i, [fullName, company, position, email, status, source, followDays]] of people.entries()) {
    const followUpAt = followDays === null ? null : new Date(Date.now() + (followDays - 1) * 24 * 60 * 60 * 1000);
    const contact = await prisma.contact.create({
      data: {
        ownerUserId: demo.id,
        profileId: profile.id,
        fullName,
        company,
        position,
        email,
        emailNormalized: email,
        status,
        source,
        followUpAt,
        tags: i % 2 ? ['event-cairo'] : ['lead'],
        createdAt: new Date(Date.now() - i * 2 * 24 * 60 * 60 * 1000),
      },
    });
    const consent = await prisma.consent.create({
      data: {
        profileId: profile.id,
        subjectEmail: email,
        policyVersion: config.consentPolicyVersion,
        text: 'I agree to share the contact details above with this profile owner so they can get in touch with me. This is not consent to marketing.',
      },
    });
    await prisma.contactExchange.create({
      data: {
        profileId: profile.id,
        contactId: contact.id,
        consentId: consent.id,
        source: source === 'QR_EXCHANGE' ? 'QR' : source === 'LINK_EXCHANGE' ? 'LINK' : 'NFC',
        payload: { fullName, email, company, position },
      },
    });
    await prisma.contactActivity.createMany({
      data: [
        { contactId: contact.id, type: 'EXCHANGE', body: 'Shared their details via your profile' },
        ...(i === 0
          ? [{ contactId: contact.id, actorUserId: demo.id, type: 'NOTE' as const, body: 'Met at the Cairo design summit. Interested in a rebrand for Q1.' }]
          : []),
      ],
    });
  }

  // ── Analytics events (last 30 days) ───────────────────────
  const events: { type: EventType; source: TrafficSource; profileId: string; cardId?: string; organizationId?: string; visitorHash: string | null; meta?: object; createdAt: Date }[] = [];
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];
  for (const [p, cardId, orgId, volume] of [
    [profile.id, cards[0].card.id, undefined, 220],
    [saraProfile.id, cards[10].card.id, org.id, 120],
  ] as const) {
    for (let i = 0; i < volume; i++) {
      const createdAt = new Date(Date.now() - Math.random() * 29 * 24 * 60 * 60 * 1000);
      const source = pick(['NFC', 'NFC', 'NFC', 'QR', 'QR', 'LINK'] as const);
      const vh = visitorHash(`seed-visitor-${Math.floor(Math.random() * volume * 0.7)}`, createdAt);
      const base = { profileId: p, organizationId: orgId, visitorHash: vh, createdAt };
      if (source !== 'LINK') events.push({ ...base, type: 'CARD_OPEN', source, cardId });
      events.push({ ...base, type: 'PROFILE_VIEW', source });
      if (Math.random() < 0.35) events.push({ ...base, type: 'CTA_CLICK', source, meta: { cta: pick(['WHATSAPP', 'EMAIL', 'BOOKING', 'LINKEDIN', 'CALL']) } });
      if (Math.random() < 0.2) events.push({ ...base, type: 'CONTACT_SAVE', source });
      if (Math.random() < 0.12) events.push({ ...base, type: 'EXCHANGE_COMPLETED', source });
    }
  }
  await prisma.analyticsEvent.createMany({ data: events });

  await prisma.notification.create({
    data: { userId: demo.id, type: 'contact.exchange', title: 'New contact: Laila Samir', body: 'Founder · Orbit Studio', link: '/dashboard/contacts' },
  });
  await prisma.auditLog.create({
    data: { actorUserId: admin.id, action: 'inventory.batch.create', entityType: 'card_batch', entityId: batch.id, meta: { quantity: 14, seed: true } },
  });

  console.log('Seeded. Accounts: admin@nfsee.test, demo@nfsee.test, sara@acme.test');
  console.log(`Demo profile: ${config.publicWebUrl}/p/mustafa`);
  console.log(`Demo card (NFC URL): ${config.publicWebUrl}/c/${cards[0].card.token}`);
  console.log('Unclaimed cards + activation codes: apps/api/prisma/seed-cards.csv');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
