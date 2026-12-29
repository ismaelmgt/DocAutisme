import { Body, Controller, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import { PRACTITIONER_PLANS, type SpecialistSubscriptionDto } from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PractitionerSubscriptionService } from './subscription.service';

const planSchema = z.object({ plan: z.enum(PRACTITIONER_PLANS) });

/** L'abonnement du praticien — le seul endroit où la plateforme se rémunère. */
@Roles('PRO', 'ADMIN')
@Controller('me/practice')
export class PractitionerSubscriptionController {
  constructor(
    private readonly subscriptions: PractitionerSubscriptionService,
  ) {}

  @Get('subscription')
  async current(@CurrentUser() user?: RequestUser): Promise<SpecialistSubscriptionDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.subscriptions.current(await this.subscriptions.specialistOf(user.id));
  }

  @Put('subscription')
  async setPlan(
    @Body(new ZodValidationPipe(planSchema))
    body: ReturnType<typeof planSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<SpecialistSubscriptionDto> {
    if (!user) throw ApiException.unauthenticated();
    const specialistId = await this.subscriptions.specialistOf(user.id);
    return this.subscriptions.setPlan(specialistId, body.plan);
  }
}
