import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import {
  availabilityExceptionSchema,
  availabilityRuleSchema,
  type AvailabilityExceptionDto,
  type AvailabilityRuleDto,
} from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AvailabilityService } from './availability.service';

const autoConfirmSchema = z.object({ autoConfirm: z.boolean() });

/** Grille de disponibilités du praticien connecté. */
@Roles('PRO', 'ADMIN')
@Controller('me/practice')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get('availability')
  async listRules(@CurrentUser() user?: RequestUser): Promise<AvailabilityRuleDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.availability.listRules(await this.availability.specialistOf(user.id));
  }

  @Post('availability')
  async createRule(
    @Body(new ZodValidationPipe(availabilityRuleSchema))
    body: ReturnType<typeof availabilityRuleSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AvailabilityRuleDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.availability.createRule(await this.availability.specialistOf(user.id), body);
  }

  @Delete('availability/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRule(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.availability.deleteRule(await this.availability.specialistOf(user.id), id);
  }

  @Get('exceptions')
  async listExceptions(@CurrentUser() user?: RequestUser): Promise<AvailabilityExceptionDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.availability.listExceptions(await this.availability.specialistOf(user.id));
  }

  @Post('exceptions')
  async createException(
    @Body(new ZodValidationPipe(availabilityExceptionSchema))
    body: ReturnType<typeof availabilityExceptionSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AvailabilityExceptionDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.availability.createException(await this.availability.specialistOf(user.id), body);
  }

  @Delete('exceptions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteException(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.availability.deleteException(await this.availability.specialistOf(user.id), id);
  }

  /** Réservations confirmées sur-le-champ, ou validées une par une. */
  @Put('auto-confirm')
  async setAutoConfirm(
    @Body(new ZodValidationPipe(autoConfirmSchema))
    body: ReturnType<typeof autoConfirmSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<{ autoConfirm: boolean }> {
    if (!user) throw ApiException.unauthenticated();
    const specialistId = await this.availability.specialistOf(user.id);
    return { autoConfirm: await this.availability.setAutoConfirm(specialistId, body.autoConfirm) };
  }
}
