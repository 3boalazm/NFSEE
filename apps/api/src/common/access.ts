import { ForbiddenException, Injectable, NotFoundException, Global, Module } from '@nestjs/common';
import { OrgRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthUser } from './auth.js';

/** Central authorization checks so every module applies the same rules. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async membership(userId: string, organizationId: string) {
    return this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
  }

  /** Throws unless the user is an active member (optionally with a given role). */
  async requireMember(user: AuthUser, organizationId: string, role?: OrgRole) {
    const m = await this.membership(user.id, organizationId);
    if (!m || m.status !== 'ACTIVE') {
      if (user.isPlatformAdmin) return null; // support access, audited by callers
      throw new ForbiddenException('Not a member of this organization');
    }
    if (role === 'ADMIN' && m.role !== 'ADMIN' && !user.isPlatformAdmin) {
      throw new ForbiddenException('Organization admin role required');
    }
    return m;
  }

  async isOrgAdmin(userId: string, organizationId: string) {
    const m = await this.membership(userId, organizationId);
    return m?.status === 'ACTIVE' && m.role === 'ADMIN';
  }

  /** Profile owner, or admin of the profile's organization. */
  async requireProfileWrite(user: AuthUser, profileId: string) {
    const profile = await this.prisma.profile.findUnique({ where: { id: profileId } });
    if (!profile) throw new NotFoundException('Profile not found');
    if (profile.userId === user.id) return profile;
    if (profile.organizationId && (await this.isOrgAdmin(user.id, profile.organizationId))) return profile;
    throw new ForbiddenException();
  }

  /**
   * Contact visibility rules:
   * - the member who captured it always sees it;
   * - org admins see contacts owned by the organization workspace;
   * - personal contacts are never exposed to the org just because of membership.
   */
  async requireContact(user: AuthUser, contactId: string) {
    const contact = await this.prisma.contact.findFirst({ where: { id: contactId, deletedAt: null } });
    if (!contact) throw new NotFoundException('Contact not found');
    if (contact.ownerUserId === user.id) return contact;
    if (contact.organizationId && (await this.isOrgAdmin(user.id, contact.organizationId))) return contact;
    throw new NotFoundException('Contact not found');
  }
}

@Global()
@Module({ providers: [AccessService], exports: [AccessService] })
export class AccessModule {}
