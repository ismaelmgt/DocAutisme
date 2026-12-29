import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@paps/shared';

export interface RequestUser {
  id: string;
  email: string;
  role: Role;
}

/** Route accessible sans jeton (annuaire public, login, inscription). */
export const IS_PUBLIC_KEY = 'paps:isPublic';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Route publique, mais qui exploite l'identité si un jeton est présent
 * (pour renseigner `isFavorite` sur les fiches).
 */
export const IS_OPTIONAL_AUTH_KEY = 'paps:optionalAuth';
export const OptionalAuth = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_OPTIONAL_AUTH_KEY, true);

export const ROLES_KEY = 'paps:roles';
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ user?: RequestUser }>();
    return request.user;
  },
);
