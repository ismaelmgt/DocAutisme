import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { z } from 'zod';
import type { PatientRecordDto, PatientSummaryDto, PracticeAgendaDto } from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AvailabilityService } from './availability.service';
import { PracticeService } from './practice.service';

/** Fenêtre par défaut : la semaine qui vient. */
const agendaQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .transform((value) => {
    const from = value.from ?? new Date();
    const to = value.to ?? new Date(from.getTime() + 7 * 86_400_000);
    return { from, to };
  });

@Roles('PRO', 'ADMIN')
@Controller('me/practice')
export class PracticeController {
  constructor(
    private readonly practice: PracticeService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get('agenda')
  async agenda(
    @Query(new ZodValidationPipe(agendaQuerySchema))
    query: ReturnType<typeof agendaQuerySchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<PracticeAgendaDto> {
    if (!user) throw ApiException.unauthenticated();
    const specialistId = await this.availability.specialistOf(user.id);
    return this.practice.agenda(specialistId, query.from, query.to);
  }

  @Get('patients')
  async patients(@CurrentUser() user?: RequestUser): Promise<PatientSummaryDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.practice.patients(await this.availability.specialistOf(user.id));
  }

  @Get('patients/:parentId')
  async patient(
    @Param('parentId', ParseUUIDPipe) parentId: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<PatientRecordDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.practice.patient(await this.availability.specialistOf(user.id), parentId);
  }
}
