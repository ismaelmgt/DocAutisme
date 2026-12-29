import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { ApiException } from '../common/api-error';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AccessService } from './access.service';

const grantSchema = z
  .object({
    userId: z.string().uuid(),
    scope: z.enum(['SPECIALIST', 'ALL']),
    specialistId: z.string().uuid().optional(),
    /** Nul = sans échéance. Un abonnement en porte une. */
    expiresAt: z.coerce.date().optional(),
    source: z.string().max(40).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.scope === 'SPECIALIST' && !value.specialistId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['specialistId'],
        message: 'Un déblocage à l’unité vise un praticien',
      });
    }
  });

@Controller()
export class AccessController {
  constructor(private readonly access: AccessService) {}

  /** Ce que le parent a débloqué : l'application y adapte ses écrans. */
  @Get('me/access')
  status(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.access.statusFor(user.id);
  }

  /**
   * Accorde un droit.
   *
   * Réservé au staff : c'est aujourd'hui le seul chemin, et il restera utile
   * quand l'encaissement existera — un support doit pouvoir débloquer un
   * compte sans passer par une carte bancaire.
   */
  @Roles('ADMIN')
  @Post('admin/access/grants')
  async grant(
    @Body(new ZodValidationPipe(grantSchema))
    body: {
      userId: string;
      scope: 'SPECIALIST' | 'ALL';
      specialistId?: string;
      expiresAt?: Date;
      source?: string;
    },
  ): Promise<{ id: string }> {
    return this.access.grant(body);
  }
}
