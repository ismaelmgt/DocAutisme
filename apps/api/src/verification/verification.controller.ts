import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  credentialConfirmSchema,
  credentialUploadRequestSchema,
  verificationDecisionSchema,
  verificationSubmitSchema,
  type VerificationDto,
} from '@paps/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { VerificationService } from './verification.service';
import { RevalidationService } from './revalidation.service';

@Controller()
export class VerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly revalidation: RevalidationService,
  ) {}

  @Roles('PRO', 'ADMIN')
  @Get('me/verification')
  mine(@CurrentUser() user?: RequestUser): Promise<VerificationDto | null> {
    if (!user) throw ApiException.unauthenticated();
    return this.verification.get(user.id);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/verification')
  submit(
    @Body(new ZodValidationPipe(verificationSubmitSchema))
    body: ReturnType<typeof verificationSubmitSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<VerificationDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.verification.submit(user.id, body);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/verification/credentials/upload-url')
  requestCredentialUpload(
    @Body(new ZodValidationPipe(credentialUploadRequestSchema))
    body: ReturnType<typeof credentialUploadRequestSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.verification.requestCredentialUpload(user.id, body);
  }

  @Roles('PRO', 'ADMIN')
  @Post('me/verification/credentials')
  confirmCredential(
    @Body(new ZodValidationPipe(credentialConfirmSchema))
    body: ReturnType<typeof credentialConfirmSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<VerificationDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.verification.confirmCredential(user.id, body);
  }

  /** Le modérateur ouvre la pièce pour l'examiner. */
  @Roles('ADMIN')
  @Get('admin/verifications/credentials/:id/content')
  async credentialContent(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const file = await this.verification.credentialContent(id);
    void reply
      .header('Content-Type', file.contentType)
      .header('Content-Disposition', `attachment; filename="${file.filename.replace(/"/g, '')}"`)
      .header('Cache-Control', 'no-store, private')
      .send(file.content);
  }

  /** File d'attente : les dossiers que l'automate a laissés passer. */
  @Roles('ADMIN')
  @Get('admin/verifications')
  queue() {
    return this.verification.queue();
  }

  @Roles('ADMIN')
  @Post('admin/verifications/:userId/decide')
  decide(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(verificationDecisionSchema))
    body: ReturnType<typeof verificationDecisionSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<VerificationDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.verification.decide(userId, user.id, body);
  }

  /** Déclenche à la demande le contrôle hebdomadaire de tout l'annuaire. */
  @Roles('ADMIN')
  @Post('admin/verifications/revalidate')
  revalidate() {
    return this.revalidation.revalidateAll();
  }
}
