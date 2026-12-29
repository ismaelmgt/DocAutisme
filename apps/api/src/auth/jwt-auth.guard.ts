import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Role } from '@paps/shared';
import { ApiException } from '../common/api-error';
import { PrismaService } from '../common/prisma.service';
import {
  IS_OPTIONAL_AUTH_KEY,
  IS_PUBLIC_KEY,
  ROLES_KEY,
  type RequestUser,
} from '../common/current-user';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
}

/**
 * Garde globale : toute route est protégée par défaut. Une route ne devient
 * publique qu'en le disant explicitement avec @Public() ou @OptionalAuth() —
 * un oubli ferme l'accès au lieu de l'ouvrir.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ?? false;
    const isOptional =
      this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, targets) ?? false;
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      user?: RequestUser;
    }>();

    const token = this.extractToken(request.headers.authorization);

    if (!token) {
      if (isPublic || isOptional) return true;
      throw ApiException.unauthenticated();
    }

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      // Le jeton d'accès vit quinze minutes et ne sait rien de ce qui a changé
      // depuis son émission. Sans cette vérification, un compte supprimé garde
      // l'API ouverte jusqu'à l'expiration de son jeton — il pourrait encore
      // écrire, réserver ou envoyer des messages alors qu'il est censé être
      // fermé. Une lecture par clef primaire, indexée, sur les seules routes
      // authentifiées.
      const compte = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { deletedAt: true },
      });
      if (!compte || compte.deletedAt) throw ApiException.unauthenticated('Compte supprimé');

      request.user = { id: payload.sub, email: payload.email, role: payload.role };
    } catch (cause) {
      // Une décision déjà prise ici ne doit pas être retournée en « jeton
      // invalide » : on la laisse remonter telle quelle.
      if (cause instanceof ApiException) throw cause;
      // Un jeton expiré sur une route optionnelle ne doit pas casser la navigation.
      if (isPublic || isOptional) return true;
      throw ApiException.unauthenticated('Session expirée, veuillez vous reconnecter');
    }

    if (requiredRoles?.length) {
      const role = request.user?.role;
      if (!role || !requiredRoles.includes(role)) {
        throw ApiException.forbidden();
      }
    }

    return true;
  }

  private extractToken(header: string | string[] | undefined): string | null {
    const raw = Array.isArray(header) ? header[0] : header;
    if (!raw) return null;
    const [scheme, value] = raw.split(' ');
    return scheme?.toLowerCase() === 'bearer' && value ? value : null;
  }
}
