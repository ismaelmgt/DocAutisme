import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  searchSpecialistsSchema,
  specialistInputSchema,
  specialistUpdateSchema,
  type Paginated,
  type SpecialistDetail,
  type SpecialistSummary,
} from '@paps/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, OptionalAuth, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { SpecialistsService } from './specialists.service';

@Controller('specialists')
export class SpecialistsController {
  constructor(private readonly specialists: SpecialistsService) {}

  /**
   * Annuaire public. Consultable sans compte (le visiteur du prototype), mais
   * si un jeton est fourni on renseigne favoris et fiches déjà débloquées.
   */
  @OptionalAuth()
  @Get()
  search(
    @Query(new ZodValidationPipe(searchSpecialistsSchema))
    query: ReturnType<typeof searchSpecialistsSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<Paginated<SpecialistSummary>> {
    return this.specialists.search(query, user?.id);
  }

  /** Fiches du professionnel connecté (déclaré avant `:id` pour ne pas être capté par lui). */
  @Roles('PRO', 'ADMIN')
  @Get('mine')
  listMine(@CurrentUser() user?: RequestUser): Promise<SpecialistSummary[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.specialists.listMine(user.id);
  }

  @OptionalAuth()
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<SpecialistDetail> {
    // Le rôle décide de ce que la fiche contient : un praticien voit les
    // coordonnées, un parent seulement s'il a débloqué.
    return this.specialists.findOne(
      id,
      user ? { id: user.id, role: user.role } : undefined,
    );
  }

  @Roles('PRO', 'ADMIN')
  @Post()
  create(
    @Body(new ZodValidationPipe(specialistInputSchema))
    body: ReturnType<typeof specialistInputSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<SpecialistDetail> {
    if (!user) throw ApiException.unauthenticated();
    return this.specialists.create(user.id, body);
  }

  @Roles('PRO', 'ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(specialistUpdateSchema))
    body: ReturnType<typeof specialistUpdateSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<SpecialistDetail> {
    if (!user) throw ApiException.unauthenticated();
    return this.specialists.update(id, user.id, user.role, body);
  }

  @Roles('PRO', 'ADMIN')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.specialists.softDelete(id, user.id, user.role);
  }
}
