import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { bannedWordSchema, moderationActionSchema } from '@paps/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { ModerationService } from './moderation.service';

/** Console d'administration — réservée au rôle ADMIN. */
@Roles('ADMIN')
@Controller('admin/moderation')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('queue')
  queue() {
    return this.moderation.listPendingSpecialists();
  }

  @Post('specialists/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.moderation.approve(id, user.id);
  }

  @Post('specialists/:id/suspend')
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema))
    body: ReturnType<typeof moderationActionSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.moderation.suspend(id, user.id, body);
  }

  @Post('specialists/:id/remove')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(moderationActionSchema))
    body: ReturnType<typeof moderationActionSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.moderation.remove(id, user.id, body);
  }

  @Get('banned-words')
  listBannedWords() {
    return this.moderation.listBannedWords();
  }

  @Post('banned-words')
  addBannedWord(
    @Body(new ZodValidationPipe(bannedWordSchema))
    body: ReturnType<typeof bannedWordSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.moderation.addBannedWord(body, user.id);
  }

  @Delete('banned-words/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeBannedWord(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.moderation.removeBannedWord(id);
  }
}
