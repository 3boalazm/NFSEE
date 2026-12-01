import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AccessService } from '../common/access.js';
import { AuditService } from '../common/audit.service.js';
import { type AuthUser, CurrentUser } from '../common/auth.js';
import { randomString } from '../common/crypto.js';
import { isValidSlug, slugify } from '../common/normalize.js';
import { LinkKind, Locale, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicProfile } from './profile.view.js';

const SECTION_KEYS = ['actions', 'about', 'contact', 'links', 'location'];
const HIDEABLE_FIELDS = ['phone', 'email', 'website', 'address', 'company', 'jobTitle', 'department', 'bio'];
const URL_OPTS = { require_protocol: true, protocols: ['http', 'https'] };

class CreateProfileDto {
  @IsString() @MinLength(2) @MaxLength(80)
  displayName: string;

  @IsOptional() @IsString() @MaxLength(80)
  jobTitle?: string;

  @IsOptional() @IsString() @MaxLength(80)
  company?: string;

  @IsOptional() @IsString()
  slug?: string;

  @IsOptional() @IsEnum(Locale)
  locale?: Locale;
}

class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80)
  displayName?: string;

  @IsOptional() @IsString() @MaxLength(80) jobTitle?: string | null;
  @IsOptional() @IsString() @MaxLength(80) company?: string | null;
  @IsOptional() @IsString() @MaxLength(80) department?: string | null;
  @IsOptional() @IsString() @MaxLength(600) bio?: string | null;
  @IsOptional() @IsString() @MaxLength(30) phone?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsEmail()
  email?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsUrl(URL_OPTS)
  website?: string | null;

  @IsOptional() @IsString() @MaxLength(200) address?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsUrl(URL_OPTS)
  mapUrl?: string | null;

  @IsOptional() @IsString() @MaxLength(300) avatarUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) coverUrl?: string | null;

  @IsOptional() @IsString()
  slug?: string;

  @IsOptional() @IsEnum(Locale)
  locale?: Locale;

  @IsOptional() @IsObject()
  theme?: Record<string, unknown>;

  @IsOptional() @IsArray() @IsIn(SECTION_KEYS, { each: true })
  sectionOrder?: string[];

  @IsOptional() @IsArray() @IsIn(HIDEABLE_FIELDS, { each: true })
  hiddenFields?: string[];

  @IsOptional() @IsBoolean()
  exchangeEnabled?: boolean;
}

class LinkDto {
  @IsEnum(LinkKind)
  kind: LinkKind;

  @IsOptional() @IsString() @MaxLength(40)
  label?: string | null;

  @IsString() @MaxLength(500)
  url: string;

  @IsOptional() @IsBoolean()
  isVisible?: boolean;

  @IsOptional() @IsBoolean()
  isCta?: boolean;

  @IsOptional() @IsInt() @Min(0)
  position?: number;
}

class ReplaceLinksDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => LinkDto)
  links: LinkDto[];
}

class SlugQuery {
  @IsString() @Matches(/^[a-z0-9-]+$/)
  slug: string;
}

/** Turn what users type ("01012345678", "@handle") into a safe link URL. */
export function normalizeLinkUrl(kind: LinkKind, raw: string): string {
  const v = raw.trim();
  switch (kind) {
    case 'WHATSAPP': {
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(v)) return v;
      let digits = v.replace(/\D/g, '');
      if (/^01\d{9}$/.test(digits)) digits = '2' + digits;
      if (digits.startsWith('00')) digits = digits.slice(2);
      if (digits.length < 8) throw new BadRequestException('Invalid WhatsApp number');
      return `https://wa.me/${digits}`;
    }
    case 'CALL': {
      const p = v.replace(/^tel:/, '').replace(/[^\d+]/g, '');
      if (p.replace(/\D/g, '').length < 6) throw new BadRequestException('Invalid phone number');
      return `tel:${p}`;
    }
    case 'EMAIL': {
      const e = v.replace(/^mailto:/, '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new BadRequestException('Invalid email');
      return `mailto:${e}`;
    }
    default: {
      const url = /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`;
      try {
        const u = new URL(url);
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
        return u.toString();
      } catch {
        throw new BadRequestException(`Invalid URL for ${kind}`);
      }
    }
  }
}

const withRelations = { links: true, organization: true } satisfies Prisma.ProfileInclude;

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  list(userId: string) {
    return this.prisma.profile.findMany({
      where: { userId },
      include: { ...withRelations, _count: { select: { activeCards: true, contacts: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async get(user: AuthUser, id: string) {
    await this.access.requireProfileWrite(user, id);
    return this.prisma.profile.findUniqueOrThrow({ where: { id }, include: withRelations });
  }

  async uniqueSlug(base: string) {
    const root = slugify(base) || 'profile';
    let candidate = root.length >= 3 ? root : `${root}-${randomString(4).toLowerCase()}`;
    for (let i = 0; i < 8; i++) {
      if (isValidSlug(candidate) && !(await this.prisma.profile.findUnique({ where: { slug: candidate } }))) {
        return candidate;
      }
      candidate = `${root}-${randomString(4, 'abcdefghijkmnpqrstuvwxyz23456789')}`;
    }
    throw new ConflictException('Could not generate a unique link');
  }

  async slugAvailable(slug: string) {
    if (!isValidSlug(slug)) return { available: false, reason: 'invalid' };
    const taken = await this.prisma.profile.findUnique({ where: { slug } });
    return { available: !taken };
  }

  async create(user: AuthUser, dto: CreateProfileDto, organizationId: string | null = null) {
    // MVP rule: one profile per user per workspace (personal or each organization).
    const existing = await this.prisma.profile.findFirst({ where: { userId: user.id, organizationId } });
    if (existing) throw new ConflictException('You already have a profile here');

    let slug: string;
    if (dto.slug) {
      if (!isValidSlug(dto.slug)) throw new BadRequestException('Link may use a-z, 0-9 and dashes (3–40 chars)');
      if (await this.prisma.profile.findUnique({ where: { slug: dto.slug } })) {
        throw new ConflictException('This link is taken');
      }
      slug = dto.slug;
    } else {
      slug = await this.uniqueSlug(dto.displayName);
    }

    const profile = await this.prisma.profile.create({
      data: {
        userId: user.id,
        organizationId,
        slug,
        displayName: dto.displayName,
        jobTitle: dto.jobTitle,
        company: dto.company,
        email: user.email,
        locale: dto.locale ?? 'en',
        sectionOrder: SECTION_KEYS,
      },
      include: withRelations,
    });
    if (!user.name) await this.prisma.user.update({ where: { id: user.id }, data: { name: dto.displayName } });
    return profile;
  }

  async update(user: AuthUser, id: string, dto: UpdateProfileDto) {
    const current = await this.access.requireProfileWrite(user, id);
    const data: Prisma.ProfileUpdateInput = {};
    const nullable = [
      'jobTitle', 'company', 'department', 'bio', 'phone', 'email', 'website',
      'address', 'mapUrl', 'avatarUrl', 'coverUrl',
    ] as const;
    for (const k of nullable) {
      if (dto[k] !== undefined) data[k] = dto[k] === '' ? null : dto[k];
    }
    if (dto.displayName !== undefined) data.displayName = dto.displayName;
    if (dto.locale) data.locale = dto.locale;
    if (dto.theme) data.theme = sanitizeTheme(dto.theme);
    if (dto.sectionOrder) data.sectionOrder = dto.sectionOrder;
    if (dto.hiddenFields) data.hiddenFields = dto.hiddenFields;
    if (dto.exchangeEnabled !== undefined) data.exchangeEnabled = dto.exchangeEnabled;
    if (dto.slug && dto.slug !== current.slug) {
      const check = await this.slugAvailable(dto.slug);
      if (!check.available) throw new ConflictException('This link is invalid or taken');
      data.slug = dto.slug;
    }
    return this.prisma.profile.update({ where: { id }, data, include: withRelations });
  }

  async replaceLinks(user: AuthUser, id: string, dto: ReplaceLinksDto) {
    await this.access.requireProfileWrite(user, id);
    const rows = dto.links.map((l, i) => ({
      profileId: id,
      kind: l.kind,
      label: l.label ?? null,
      url: normalizeLinkUrl(l.kind, l.url),
      isVisible: l.isVisible ?? true,
      isCta: l.isCta ?? false,
      position: l.position ?? i,
    }));
    await this.prisma.$transaction([
      this.prisma.profileLink.deleteMany({ where: { profileId: id } }),
      this.prisma.profileLink.createMany({ data: rows }),
    ]);
    return this.prisma.profile.findUniqueOrThrow({ where: { id }, include: withRelations });
  }

  async setPublished(user: AuthUser, id: string, published: boolean) {
    await this.access.requireProfileWrite(user, id);
    const profile = await this.prisma.profile.update({
      where: { id },
      data: published ? { status: 'PUBLISHED', publishedAt: new Date() } : { status: 'DRAFT' },
      include: withRelations,
    });
    await this.audit.log({
      actorUserId: user.id,
      organizationId: profile.organizationId,
      action: published ? 'profile.publish' : 'profile.unpublish',
      entityType: 'profile',
      entityId: id,
    });
    return profile;
  }
}

const THEME_PRESETS = ['minimal', 'midnight', 'sand', 'ocean', 'forest', 'brand'];
const FONTS = ['inter', 'cairo', 'ibm-plex', 'tajawal', 'serif'];
const BUTTONS = ['rounded', 'pill', 'square'];
const HEX = /^#[0-9a-fA-F]{6}$/;

function sanitizeTheme(t: Record<string, unknown>): Prisma.InputJsonValue {
  const out: Record<string, string> = {};
  if (typeof t.preset === 'string' && THEME_PRESETS.includes(t.preset)) out.preset = t.preset;
  if (typeof t.primary === 'string' && HEX.test(t.primary)) out.primary = t.primary;
  if (typeof t.background === 'string' && HEX.test(t.background)) out.background = t.background;
  if (typeof t.font === 'string' && FONTS.includes(t.font)) out.font = t.font;
  if (typeof t.buttonStyle === 'string' && BUTTONS.includes(t.buttonStyle)) out.buttonStyle = t.buttonStyle;
  return out;
}

@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.profiles.list(user.id);
  }

  @Get('slug-available')
  slugAvailable(@Query() q: SlugQuery) {
    return this.profiles.slugAvailable(q.slug);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProfileDto) {
    return this.profiles.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.profiles.get(user, id);
  }

  /** The exact payload the public page will render — used for the editor preview. */
  @Get(':id/preview')
  async preview(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return toPublicProfile(await this.profiles.get(user, id));
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateProfileDto) {
    return this.profiles.update(user, id, dto);
  }

  @Put(':id/links')
  replaceLinks(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReplaceLinksDto) {
    return this.profiles.replaceLinks(user, id, dto);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.profiles.setPublished(user, id, true);
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  unpublish(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.profiles.setPublished(user, id, false);
  }
}

@Module({ controllers: [ProfilesController], providers: [ProfilesService], exports: [ProfilesService] })
export class ProfilesModule {}
