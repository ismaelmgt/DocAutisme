import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  parentProfileUpdateSchema,
  type ParentAgendaDto,
  type ParentProfileDto,
} from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ParentService } from './parent.service';

/** Espace parent : sa fiche d'identité et son agenda de rendez-vous. */
@Roles('PARENT', 'ADMIN')
@Controller('me')
export class ParentController {
  constructor(private readonly parent: ParentService) {}

  @Get('profile')
  profile(@CurrentUser() user?: RequestUser): Promise<ParentProfileDto | null> {
    if (!user) throw ApiException.unauthenticated();
    return this.parent.getProfile(user.id);
  }

  @Put('profile')
  saveProfile(
    @Body(new ZodValidationPipe(parentProfileUpdateSchema))
    body: ReturnType<typeof parentProfileUpdateSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<ParentProfileDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.parent.saveProfile(user.id, body);
  }

  @Get('agenda')
  agenda(@CurrentUser() user?: RequestUser): Promise<ParentAgendaDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.parent.agenda(user.id);
  }
}
