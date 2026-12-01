import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  IsUrl,
} from 'class-validator';
import { AccessService } from '../common/access.js';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser, Public } from '../common/auth.js';
import { randomString, randomToken, sha256 } from '../common/crypto.js';
import { isValidSlug, normalizeEmail, slugify } from '../common/normalize.js';
import { config } from '../config.js';
import { CardsModule, CardsService, cardView } from '../cards/cards.module.js';
import { ContactOwnership, Locale, MembershipStatus, OrgRole, Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.module.js';
import { inviteEmail } from '../mail/templates.js';
import { NotificationsService } from '../notifications/notifications.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProfilesModule, ProfilesService } from '../profiles/profiles.module.js';

const HEX = /^#[0-9a-fA-F]{6}$/;
const URL_OPTS = { require_protocol: true, protocols: ['http', 'https'] };

class CreateOrgDto {
  @IsString() @MinLength(2) @MaxLength(80)
  name: string;
}

class UpdateOrgDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(300) logoUrl?: string | null;
  @IsOptional() @Matches(HEX) brandColor?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(HEX) accentColor?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsEmail() contactEmail?: string | null;
  @IsOptional() @IsString() @MaxLength(30) contactPhone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsUrl(URL_OPTS) website?: string | null;
  @IsOptional() @IsString() @MaxLength(200) address?: string | null;
  @IsOptional() @IsEnum(Locale) defaultLocale?: Locale;
  @IsOptional() @IsEnum(ContactOwnership) contactOwnership?: ContactOwnership;
}

class InviteDto {
  @IsEmail()
  email: string;

  @IsOptional() @IsEnum(OrgRole)
  role?: OrgRole;
}

class UpdateMemberDto {
  @IsOptional() @IsEnum(OrgRole) role?: OrgRole;
  @IsOptional() @IsEnum(MembershipStatus) status?: MembershipStatus;
}

class OrgClaimDto {
  @IsString() @MinLength(8) @MaxLength(32)
  code: string;
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly profiles: ProfilesService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) {}

  async create(user: AuthUser, dto: CreateOrgDto) {
    let slug = slugify(dto.name) || 'org';
    if (!isValidSlug(slug) || (await this.prisma.organization.findUnique({ where: { slug } }))) {
      slug = `${slug.slice(0, 30)}-${randomString(4, 'abcdefghjkmnpqrstuvwxyz23456789')}`;
    }
    const org = await this.prisma.organization.create({
      data: {
        name: dto.name,
        slug,
        memberships: { create: { userId: user.id, role: 'ADMIN' } },
      },
    });
    await this.audit.log({ actorUserId: user.id, organizationId: org.id, action: 'org.create', entityType: 'organization', entityId: org.id });
    return org;
  }

  mine(userId: string) {
    return this.prisma.membership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async get(user: AuthUser, id: string) {
    const m = await this.access.requireMember(user, id);
    const org = await this.prisma.organization.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            memberships: { where: { status: 'ACTIVE' } },
            cards: true,
            contacts: { where: { deletedAt: null } },
          },
        },
      },
    });
    if (!org) throw new NotFoundException();
    return { ...org, myRole: m?.role ?? 'ADMIN' };
  }

  async update(user: AuthUser, id: string, dto: UpdateOrgDto, ip?: string) {
    await this.access.requireMember(user, id, 'ADMIN');
    const data: Prisma.OrganizationUpdateInput = {};
    for (const [k, v] of Object.entries(dto)) {
      if (v !== undefined) (data as Record<string, unknown>)[k] = v === '' ? null : v;
    }
    const org = await this.prisma.organization.update({ where: { id }, data });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: id,
      action: 'org.update',
      entityType: 'organization',
      entityId: id,
      meta: { fields: Object.keys(data) },
      ip,
    });
    return org;
  }

  async members(user: AuthUser, id: string) {
    await this.access.requireMember(user, id, 'ADMIN');
    return this.prisma.membership.findMany({
      where: { organizationId: id },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      include: {
        user: {
          select: {
            id: true, email: true, name: true, lastLoginAt: true,
            profiles: {
              where: { organizationId: id },
              select: { id: true, slug: true, displayName: true, status: true, jobTitle: true, avatarUrl: true },
            },
            ownedCards: { where: { organizationId: id }, select: { id: true, serial: true, status: true } },
          },
        },
      },
    });
  }

  async updateMember(user: AuthUser, orgId: string, memberId: string, dto: UpdateMemberDto, ip?: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    const member = await this.prisma.membership.findFirst({ where: { id: memberId, organizationId: orgId } });
    if (!member) throw new NotFoundException('Member not found');

    const demoting = (dto.role === 'MEMBER' || dto.status === 'REMOVED') && member.role === 'ADMIN';
    if (demoting) {
      const admins = await this.prisma.membership.count({
        where: { organizationId: orgId, role: 'ADMIN', status: 'ACTIVE' },
      });
      if (admins <= 1) throw new BadRequestException('An organization needs at least one admin');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.membership.update({ where: { id: memberId }, data: { role: dto.role, status: dto.status } });
      if (dto.status === 'REMOVED') {
        // Employee left: stop their org cards from routing and take the org profile offline.
        await tx.card.updateMany({
          where: { organizationId: orgId, ownerUserId: member.userId, status: { in: ['ACTIVE', 'PENDING_ACTIVATION'] } },
          data: { status: 'SUSPENDED', suspendedAt: new Date() },
        });
        await tx.profile.updateMany({
          where: { organizationId: orgId, userId: member.userId },
          data: { status: 'DRAFT' },
        });
      }
      await this.audit.log(
        {
          actorUserId: user.id,
          organizationId: orgId,
          action: dto.status === 'REMOVED' ? 'org.member.remove' : 'org.member.update',
          entityType: 'membership',
          entityId: memberId,
          meta: { userId: member.userId, role: dto.role ?? null, status: dto.status ?? null },
          ip,
        },
        tx,
      );
    });
    return this.members(user, orgId);
  }

  async invite(user: AuthUser, orgId: string, dto: InviteDto, ip?: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    const email = normalizeEmail(dto.email)!;
    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      const m = await this.access.membership(existingUser.id, orgId);
      if (m?.status === 'ACTIVE') throw new BadRequestException('Already a member');
    }
    const token = randomToken(24);
    const invite = await this.prisma.invite.create({
      data: {
        organizationId: orgId,
        email,
        role: dto.role ?? 'MEMBER',
        tokenHash: sha256(token),
        invitedById: user.id,
        expiresAt: new Date(Date.now() + config.inviteTtlDays * 24 * 60 * 60 * 1000),
      },
      include: { organization: { select: { name: true, defaultLocale: true } } },
    });
    const inviteUrl = `${config.publicWebUrl}/invite/${token}`;

    // Email the invite; the admin still gets the link to share manually if delivery fails.
    let emailSent = false;
    if (this.mail.enabled) {
      try {
        await this.mail.send({
          to: email,
          tag: 'invite',
          replyTo: user.email,
          idempotencyKey: `invite-${invite.id}`,
          ...inviteEmail(existingUser?.locale ?? invite.organization.defaultLocale, {
            orgName: invite.organization.name,
            inviterName: user.name ?? user.email,
            inviteUrl,
            expiresAt: invite.expiresAt,
          }),
        });
        emailSent = true;
      } catch {
        emailSent = false;
      }
    }

    if (existingUser) {
      await this.notifications.notify({
        userId: existingUser.id,
        type: 'org.invite',
        title: `You're invited to join ${invite.organization.name}`,
        link: `/invite/${token}`,
      });
    }
    await this.audit.log({
      actorUserId: user.id,
      organizationId: orgId,
      action: 'org.invite',
      entityType: 'invite',
      entityId: invite.id,
      meta: { email, role: invite.role, emailSent },
      ip,
    });
    return { id: invite.id, email, role: invite.role, expiresAt: invite.expiresAt, inviteUrl, emailSent };
  }

  async invites(user: AuthUser, orgId: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    return this.prisma.invite.findMany({
      where: { organizationId: orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvite(user: AuthUser, orgId: string, inviteId: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    await this.prisma.invite.updateMany({ where: { id: inviteId, organizationId: orgId }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  private async findInvite(token: string) {
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash: sha256(token) },
      include: { organization: { select: { id: true, name: true, logoUrl: true, brandColor: true } } },
    });
    if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
      throw new NotFoundException('This invite is invalid or has expired');
    }
    return invite;
  }

  async previewInvite(token: string) {
    const i = await this.findInvite(token);
    return { organization: i.organization, email: i.email, role: i.role };
  }

  /** Accepting creates (or reactivates) the membership and an organization profile pre-filled with branding. */
  async acceptInvite(user: AuthUser, token: string) {
    const invite = await this.findInvite(token);
    if (normalizeEmail(user.email) !== invite.email) {
      throw new ForbiddenException(`This invite was sent to ${invite.email}. Sign in with that email.`);
    }
    const orgId = invite.organizationId;
    await this.prisma.$transaction(async (tx) => {
      await tx.membership.upsert({
        where: { userId_organizationId: { userId: user.id, organizationId: orgId } },
        create: { userId: user.id, organizationId: orgId, role: invite.role },
        update: { status: 'ACTIVE', role: invite.role },
      });
      await tx.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
      await this.audit.log(
        { actorUserId: user.id, organizationId: orgId, action: 'org.invite.accept', entityType: 'invite', entityId: invite.id },
        tx,
      );
    });

    const existing = await this.prisma.profile.findFirst({ where: { userId: user.id, organizationId: orgId } });
    if (!existing) {
      const personal = await this.prisma.profile.findFirst({ where: { userId: user.id, organizationId: null } });
      const created = await this.profiles.create(
        user,
        {
          displayName: personal?.displayName ?? user.name ?? user.email.split('@')[0],
          jobTitle: personal?.jobTitle ?? undefined,
          company: invite.organization.name,
        },
        orgId,
      );
      await this.prisma.profile.update({ where: { id: created.id }, data: { theme: { preset: 'brand' } } });
    }
    return { organizationId: orgId };
  }

  async orgProfiles(user: AuthUser, orgId: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    return this.prisma.profile.findMany({
      where: { organizationId: orgId },
      select: { id: true, slug: true, displayName: true, status: true, userId: true },
      orderBy: { displayName: 'asc' },
    });
  }

  async cards(user: AuthUser, orgId: string) {
    await this.access.requireMember(user, orgId, 'ADMIN');
    const cards = await this.prisma.card.findMany({
      where: { organizationId: orgId },
      include: {
        activeProfile: { select: { id: true, slug: true, displayName: true, status: true } },
        owner: { select: { id: true, email: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return cards.map(cardView);
  }
}

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly orgs: OrganizationsService,
    private readonly cards: CardsService,
    private readonly access: AccessService,
  ) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrgDto) {
    return this.orgs.create(user, dto);
  }

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.orgs.mine(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orgs.get(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateOrgDto, @Req() req: AppRequest) {
    return this.orgs.update(user, id, dto, clientIp(req));
  }

  @Get(':id/members')
  members(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orgs.members(user, id);
  }

  @Patch(':id/members/:memberId')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberDto,
    @Req() req: AppRequest,
  ) {
    return this.orgs.updateMember(user, id, memberId, dto, clientIp(req));
  }

  @Get(':id/invites')
  invites(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orgs.invites(user, id);
  }

  @Post(':id/invites')
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  invite(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: InviteDto, @Req() req: AppRequest) {
    return this.orgs.invite(user, id, dto, clientIp(req));
  }

  @Delete(':id/invites/:inviteId')
  @HttpCode(200)
  revokeInvite(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('inviteId') inviteId: string) {
    return this.orgs.revokeInvite(user, id, inviteId);
  }

  @Get(':id/profiles')
  profiles(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orgs.orgProfiles(user, id);
  }

  @Get(':id/cards')
  orgCards(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orgs.cards(user, id);
  }

  /** Claim a card into the organization's pool; assign it to a member's org profile afterwards. */
  @Post(':id/cards/claim')
  @Throttle({ default: { limit: 60, ttl: 60 * 60_000 } })
  async claim(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: OrgClaimDto, @Req() req: AppRequest) {
    await this.access.requireMember(user, id, 'ADMIN');
    return this.cards.claim(user, dto.code, { organizationId: id, ip: clientIp(req) });
  }
}

@Controller('invites')
export class InvitesController {
  constructor(private readonly orgs: OrganizationsService) {}

  @Public()
  @Get(':token')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  preview(@Param('token') token: string) {
    return this.orgs.previewInvite(token);
  }

  @Post(':token/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.orgs.acceptInvite(user, token);
  }
}

@Module({
  imports: [CardsModule, ProfilesModule],
  controllers: [OrganizationsController, InvitesController],
  providers: [OrganizationsService],
})
export class OrganizationsModule {}
