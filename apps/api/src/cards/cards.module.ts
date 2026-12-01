import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import QRCode from 'qrcode';
import { AccessService } from '../common/access.js';
import { AuditService } from '../common/audit.service.js';
import { type AppRequest, type AuthUser, clientIp, CurrentUser } from '../common/auth.js';
import { activationCodeHash } from '../common/crypto.js';
import { config } from '../config.js';
import { Card, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export class ClaimCardDto {
  @IsString() @MinLength(8) @MaxLength(32)
  code: string;

  @IsOptional() @IsString()
  profileId?: string;
}

class AssignDto {
  @IsString()
  profileId: string;
}

class UpdateCardDto {
  @IsOptional() @IsString() @MaxLength(60)
  label?: string;
}

class ReplaceDto {
  @IsString() @MinLength(8) @MaxLength(32)
  code: string;
}

class QrQuery {
  @IsOptional() @IsIn(['svg', 'png'])
  format?: 'svg' | 'png';
}

export function cardUrls(token: string) {
  return {
    nfcUrl: `${config.publicWebUrl}/c/${token}`,
    qrUrl: `${config.publicWebUrl}/c/${token}?s=qr`,
  };
}

const cardInclude = {
  activeProfile: { select: { id: true, slug: true, displayName: true, status: true } },
  owner: { select: { id: true, email: true, name: true } },
} satisfies Prisma.CardInclude;

export function cardView(card: Prisma.CardGetPayload<{ include: typeof cardInclude }>) {
  return { ...card, ...cardUrls(card.token) };
}

const INVALID_CODE = 'Invalid, expired or already used activation code';

@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  /** Personal owner, admin of the card's organization, or platform admin. */
  async requireManage(user: AuthUser, cardId: string): Promise<Card> {
    const card = await this.prisma.card.findUnique({ where: { id: cardId } });
    if (!card) throw new NotFoundException('Card not found');
    if (user.isPlatformAdmin) return card;
    if (card.organizationId) {
      if (await this.access.isOrgAdmin(user.id, card.organizationId)) return card;
      // a member holding an org card can view it and suspend it if lost, nothing else
      if (card.ownerUserId === user.id) return card;
      throw new NotFoundException('Card not found');
    }
    if (card.ownerUserId === user.id) return card;
    throw new NotFoundException('Card not found');
  }

  private async requireFullControl(user: AuthUser, card: Card) {
    if (user.isPlatformAdmin) return;
    if (card.organizationId) {
      if (!(await this.access.isOrgAdmin(user.id, card.organizationId))) {
        throw new ForbiddenException('Only your organization admin can change this card');
      }
    }
  }

  listMine(userId: string) {
    return this.prisma.card
      .findMany({ where: { ownerUserId: userId }, include: cardInclude, orderBy: { createdAt: 'desc' } })
      .then((cards) => cards.map(cardView));
  }

  async getOne(user: AuthUser, id: string) {
    await this.requireManage(user, id);
    const card = await this.prisma.card.findUniqueOrThrow({ where: { id }, include: cardInclude });
    const history = await this.prisma.cardAssignment.findMany({
      where: { cardId: id },
      include: { profile: { select: { displayName: true, slug: true } } },
      orderBy: { assignedAt: 'desc' },
      take: 20,
    });
    return { ...cardView(card), history };
  }

  /**
   * Claim a card with the one-time code from its packaging.
   * The code is consumed atomically (conditional update) so it can never be reused,
   * even under concurrent requests. The NFC URL/UID alone never proves ownership.
   */
  async claim(
    user: AuthUser,
    code: string,
    opts: { profileId?: string; organizationId?: string; ip?: string },
  ) {
    const ac = await this.prisma.activationCode.findUnique({
      where: { codeHash: activationCodeHash(code) },
      include: { card: true },
    });
    if (!ac || ac.consumedAt || ac.expiresAt < new Date() || ac.card.status !== 'UNASSIGNED') {
      throw new BadRequestException(INVALID_CODE);
    }
    if (ac.card.organizationId && ac.card.organizationId !== opts.organizationId) {
      // card pre-allocated by the platform to a specific organization
      throw new BadRequestException(INVALID_CODE);
    }

    let profileId = opts.profileId;
    if (!profileId && !opts.organizationId) {
      const mine = await this.prisma.profile.findMany({ where: { userId: user.id, organizationId: null } });
      if (mine.length === 1) profileId = mine[0].id;
    }
    if (profileId) {
      const profile = await this.access.requireProfileWrite(user, profileId);
      if ((profile.organizationId ?? null) !== (opts.organizationId ?? null)) {
        throw new BadRequestException('Profile does not belong to this workspace');
      }
    }

    const cardId = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.activationCode.updateMany({
        where: { id: ac.id, consumedAt: null },
        data: { consumedAt: new Date(), consumedById: user.id },
      });
      if (consumed.count !== 1) throw new BadRequestException(INVALID_CODE);

      await tx.card.update({
        where: { id: ac.cardId },
        data: {
          ownerUserId: opts.organizationId ? null : user.id,
          organizationId: opts.organizationId ?? null,
          status: 'PENDING_ACTIVATION',
        },
      });
      if (profileId) await this.linkProfile(tx, ac.cardId, profileId, user.id, 'claim');
      await this.audit.log(
        {
          actorUserId: user.id,
          organizationId: opts.organizationId,
          action: 'card.claim',
          entityType: 'card',
          entityId: ac.cardId,
          meta: { serial: ac.card.serial, profileId: profileId ?? null },
          ip: opts.ip,
        },
        tx,
      );
      return ac.cardId;
    });
    return this.getOne(user, cardId);
  }

  /** Ends the current assignment and links the card to a profile (history is kept). */
  async linkProfile(tx: Prisma.TransactionClient, cardId: string, profileId: string, actorId: string, reason: string) {
    await tx.cardAssignment.updateMany({ where: { cardId, endedAt: null }, data: { endedAt: new Date() } });
    await tx.cardAssignment.create({ data: { cardId, profileId, assignedById: actorId, reason } });
    const card = await tx.card.findUniqueOrThrow({ where: { id: cardId } });
    await tx.card.update({
      where: { id: cardId },
      data: {
        activeProfileId: profileId,
        status: card.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        activatedAt: card.activatedAt ?? new Date(),
      },
    });
  }

  async assign(user: AuthUser, cardId: string, profileId: string, ip?: string) {
    const card = await this.requireManage(user, cardId);
    await this.requireFullControl(user, card);
    if (card.status === 'RETIRED' || card.status === 'UNASSIGNED') {
      throw new BadRequestException('This card cannot be assigned');
    }
    const profile = await this.prisma.profile.findUnique({ where: { id: profileId } });
    if (!profile) throw new NotFoundException('Profile not found');
    const sameWorkspace = card.organizationId
      ? profile.organizationId === card.organizationId
      : profile.userId === card.ownerUserId && !profile.organizationId;
    if (!sameWorkspace) throw new BadRequestException('Profile does not belong to this card’s workspace');

    await this.prisma.$transaction(async (tx) => {
      await this.linkProfile(tx, cardId, profileId, user.id, 'assign');
      if (card.organizationId) {
        // the org card is now held by the profile's member
        await tx.card.update({ where: { id: cardId }, data: { ownerUserId: profile.userId } });
      }
      await this.audit.log(
        {
          actorUserId: user.id,
          organizationId: card.organizationId,
          action: 'card.assign',
          entityType: 'card',
          entityId: cardId,
          meta: { profileId, previousProfileId: card.activeProfileId },
          ip,
        },
        tx,
      );
    });
    return this.getOne(user, cardId);
  }

  async unassign(user: AuthUser, cardId: string, ip?: string) {
    const card = await this.requireManage(user, cardId);
    await this.requireFullControl(user, card);
    await this.prisma.$transaction(async (tx) => {
      await tx.cardAssignment.updateMany({ where: { cardId, endedAt: null }, data: { endedAt: new Date() } });
      await tx.card.update({
        where: { id: cardId },
        data: {
          activeProfileId: null,
          status: card.status === 'SUSPENDED' ? 'SUSPENDED' : 'PENDING_ACTIVATION',
          ...(card.organizationId ? { ownerUserId: null } : {}),
        },
      });
      await this.audit.log(
        { actorUserId: user.id, organizationId: card.organizationId, action: 'card.unassign', entityType: 'card', entityId: cardId, ip },
        tx,
      );
    });
    return this.getOne(user, cardId);
  }

  async setSuspended(user: AuthUser, cardId: string, suspend: boolean, ip?: string) {
    const card = await this.requireManage(user, cardId);
    if (!suspend) await this.requireFullControl(user, card); // members may suspend, not reactivate
    if (card.status === 'RETIRED' || card.status === 'UNASSIGNED') {
      throw new BadRequestException('This card cannot be changed');
    }
    await this.prisma.card.update({
      where: { id: cardId },
      data: suspend
        ? { status: 'SUSPENDED', suspendedAt: new Date() }
        : { status: card.activeProfileId ? 'ACTIVE' : 'PENDING_ACTIVATION', suspendedAt: null },
    });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: card.organizationId,
      action: suspend ? 'card.suspend' : 'card.reactivate',
      entityType: 'card',
      entityId: cardId,
      ip,
    });
    return this.getOne(user, cardId);
  }

  /** Lost/damaged card: claim a new card with its code, move the profile, retire the old one permanently. */
  async replace(user: AuthUser, oldCardId: string, newCode: string, ip?: string) {
    const old = await this.requireManage(user, oldCardId);
    await this.requireFullControl(user, old);
    if (old.status === 'RETIRED') throw new BadRequestException('Card already retired');

    const fresh = await this.claim(user, newCode, {
      profileId: old.activeProfileId ?? undefined,
      organizationId: old.organizationId ?? undefined,
      ip,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.cardAssignment.updateMany({ where: { cardId: oldCardId, endedAt: null }, data: { endedAt: new Date() } });
      await tx.card.update({
        where: { id: oldCardId },
        data: { status: 'RETIRED', activeProfileId: null, replacedById: fresh.id, suspendedAt: new Date() },
      });
      if (old.organizationId && old.ownerUserId) {
        await tx.card.update({ where: { id: fresh.id }, data: { ownerUserId: old.ownerUserId } });
      }
      await this.audit.log(
        {
          actorUserId: user.id,
          organizationId: old.organizationId,
          action: 'card.replace',
          entityType: 'card',
          entityId: oldCardId,
          meta: { newCardId: fresh.id },
          ip,
        },
        tx,
      );
    });
    return this.getOne(user, fresh.id);
  }

  async updateLabel(user: AuthUser, cardId: string, label?: string) {
    await this.requireManage(user, cardId);
    await this.prisma.card.update({ where: { id: cardId }, data: { label: label ?? null } });
    return this.getOne(user, cardId);
  }
}

@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.cards.listMine(user.id);
  }

  @Post('claim')
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  claim(@CurrentUser() user: AuthUser, @Body() dto: ClaimCardDto, @Req() req: AppRequest) {
    return this.cards.claim(user, dto.code, { profileId: dto.profileId, ip: clientIp(req) });
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.cards.getOne(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateCardDto) {
    return this.cards.updateLabel(user, id, dto.label);
  }

  @Post(':id/assign')
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AssignDto, @Req() req: AppRequest) {
    return this.cards.assign(user, id, dto.profileId, clientIp(req));
  }

  @Post(':id/unassign')
  @HttpCode(200)
  unassign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.cards.unassign(user, id, clientIp(req));
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.cards.setSuspended(user, id, true, clientIp(req));
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: AppRequest) {
    return this.cards.setSuspended(user, id, false, clientIp(req));
  }

  @Post(':id/replace')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  replace(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReplaceDto, @Req() req: AppRequest) {
    return this.cards.replace(user, id, dto.code, clientIp(req));
  }

  @Get(':id/qr')
  async qr(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() q: QrQuery, @Res() res: Response) {
    const card = await this.cards.requireManage(user, id);
    const { qrUrl } = cardUrls(card.token);
    const filename = `nfsee-${card.serial}`;
    if (q.format === 'png') {
      const png = await QRCode.toBuffer(qrUrl, { width: 1024, margin: 2, errorCorrectionLevel: 'M' });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="${filename}.png"`);
      res.send(png);
      return;
    }
    const svg = await QRCode.toString(qrUrl, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `inline; filename="${filename}.svg"`);
    res.send(svg);
  }
}

@Module({ controllers: [CardsController], providers: [CardsService], exports: [CardsService] })
export class CardsModule {}
