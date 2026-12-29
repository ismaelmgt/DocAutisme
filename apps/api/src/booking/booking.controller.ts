import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  bookingSchema,
  cancellationSchema,
  closePathwaySchema,
  outcomeSchema,
  rescheduleSchema,
  slotQuerySchema,
  type AppointmentSummaryDto,
  type CarePathwayDetailDto,
  type CarePathwaySummaryDto,
  type ReminderDto,
  type SlotsResponseDto,
} from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, OptionalAuth, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AppointmentsService } from './appointments.service';
import { AvailabilityService } from './availability.service';
import { PathwaysService } from './pathways.service';
import { RemindersService } from './reminders.service';
import { SlotsService } from './slots.service';

@Controller()
export class BookingController {
  constructor(
    private readonly slots: SlotsService,
    private readonly appointments: AppointmentsService,
    private readonly reminders: RemindersService,
    private readonly pathways: PathwaysService,
    private readonly availability: AvailabilityService,
  ) {}

  /**
   * Créneaux libres d'un praticien.
   *
   * Consultable sans compte : un parent doit pouvoir juger d'un délai d'attente
   * avant de s'inscrire.
   */
  @OptionalAuth()
  @Get('specialists/:id/slots')
  slotsFor(
    @Param('id', ParseUUIDPipe) specialistId: string,
    @Query(new ZodValidationPipe(slotQuerySchema))
    query: ReturnType<typeof slotQuerySchema.parse>,
  ): Promise<SlotsResponseDto> {
    return this.slots.forSpecialist(specialistId, query.from, query.to, query.consultationType);
  }

  @Roles('PARENT', 'ADMIN')
  @Post('specialists/:id/appointments')
  book(
    @Param('id', ParseUUIDPipe) specialistId: string,
    @Body(new ZodValidationPipe(bookingSchema))
    body: ReturnType<typeof bookingSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.book(user.id, specialistId, body);
  }

  @Roles('PARENT', 'ADMIN')
  @Post('me/appointments/:id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancellationSchema))
    body: ReturnType<typeof cancellationSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.cancelByParent(id, user.id, body);
  }

  @Roles('PARENT', 'ADMIN')
  @Post('me/appointments/:id/reschedule')
  reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rescheduleSchema))
    body: ReturnType<typeof rescheduleSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.reschedule(id, { parentId: user.id }, body);
  }

  /** Prises en charge du parent : un enfant, un praticien, une série de séances. */
  @Roles('PARENT', 'ADMIN')
  @Get('me/pathways')
  listPathways(@CurrentUser() user?: RequestUser): Promise<CarePathwaySummaryDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.pathways.listForParent(user.id);
  }

  @Roles('PARENT', 'ADMIN')
  @Get('me/pathways/:id')
  pathway(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<CarePathwayDetailDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.pathways.detailForParent(id, user.id);
  }

  @Roles('PRO', 'ADMIN')
  @Get('me/practice/pathways')
  practicePathways(
    @Query('parentId') parentId: string | undefined,
    @CurrentUser() user?: RequestUser,
  ): Promise<CarePathwaySummaryDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.availability
      .specialistOf(user.id)
      .then((specialistId) => this.pathways.listForSpecialist(specialistId, parentId));
  }

  /** Clôture d'un suivi : décision du praticien, pas du parent. */
  @Roles('PRO', 'ADMIN')
  @Post('me/practice/pathways/:id/close')
  closePathway(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(closePathwaySchema))
    body: ReturnType<typeof closePathwaySchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<CarePathwaySummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.pathways.close(id, user.id, body);
  }

  /** Rappels remis au parent : deux jours avant, puis la veille. */
  @Roles('PARENT', 'ADMIN')
  @Get('me/reminders')
  listReminders(@CurrentUser() user?: RequestUser): Promise<ReminderDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.reminders.forParent(user.id);
  }

  @Roles('PARENT', 'ADMIN')
  @Post('me/reminders/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markReminderRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.reminders.markRead(id, user.id);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/practice/appointments/:id/reschedule')
  rescheduleByPro(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rescheduleSchema))
    body: ReturnType<typeof rescheduleSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.reschedule(id, { ownerId: user.id }, body);
  }

  /**
   * Passe les rappels en revue sans attendre l'heure ronde.
   *
   * Même usage que la revalidation de l'annuaire : un opérateur doit pouvoir
   * déclencher le contrôle après une reprise de service.
   */
  @Roles('ADMIN')
  @Post('admin/reminders/run')
  runReminders(): Promise<{ created: number }> {
    return this.reminders.createDueReminders().then((created) => ({ created }));
  }

  /** Séance effectuée ou absence : seul le praticien constate, après l'heure. */
  @Roles('PRO', 'ADMIN')
  @Post('me/practice/appointments/:id/outcome')
  setOutcome(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(outcomeSchema))
    body: ReturnType<typeof outcomeSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.setOutcome(id, user.id, body);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/practice/appointments/:id/confirm')
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.confirm(id, user.id);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/practice/appointments/:id/decline')
  decline(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancellationSchema))
    body: ReturnType<typeof cancellationSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AppointmentSummaryDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.appointments.declineOrCancel(id, user.id, body);
  }
}
