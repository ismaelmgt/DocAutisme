import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { SpecialistSummary } from '@paps/shared';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../common/prisma.service';
import { SpecialistsService } from '../specialists/specialists.service';

@Roles('PARENT', 'ADMIN')
@Controller('me/favorites')
export class FavoritesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly specialists: SpecialistsService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  async list(@CurrentUser() user?: RequestUser): Promise<SpecialistSummary[]> {
    if (!user) throw ApiException.unauthenticated();

    const favorites = await this.prisma.favorite.findMany({
      where: { userId: user.id, specialist: { status: 'ACTIVE', deletedAt: null } },
      orderBy: { createdAt: 'desc' },
      select: { specialistId: true },
    });
    if (favorites.length === 0) return [];

    const page = await this.specialists.search(
      { sortBy: 'RATING', page: 1, perPage: 50 },
      user.id,
    );
    const favoriteIds = new Set(favorites.map((f) => f.specialistId));
    return page.items.filter((item) => favoriteIds.has(item.id));
  }

  @Put(':specialistId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(
    @Param('specialistId', ParseUUIDPipe) specialistId: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    try {
      await this.prisma.favorite.create({ data: { userId: user.id, specialistId } });
      const target = await this.prisma.specialist.findUnique({
        where: { id: specialistId },
        select: { ownerId: true },
      });
      if (target?.ownerId) {
        await this.notifications.notify({
          userId: target.ownerId,
          kind: 'FAVORITE_ADDED',
          title: 'Une famille vous a mis en favori',
          // Sans nommer la famille : elle n'a pas encore choisi de se montrer.
          body: 'Un parent vient d’ajouter votre fiche à ses favoris.',
          targetType: 'SPECIALIST',
          targetId: specialistId,
        });
      }
    } catch (error) {
      // Déjà en favori : l'opération est idempotente, pas une erreur.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw ApiException.notFound('Praticien introuvable');
      }
      throw error;
    }
  }

  @Delete(':specialistId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('specialistId', ParseUUIDPipe) specialistId: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.prisma.favorite.deleteMany({ where: { userId: user.id, specialistId } });
  }
}
