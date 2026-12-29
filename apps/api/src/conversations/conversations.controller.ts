import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  sendMessageSchema,
  type ConversationSummary,
  type ConversationThread,
  type MessageDto,
} from '@paps/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { ConversationsService } from './conversations.service';

/**
 * Messagerie.
 *
 * Les routes vivent sous /me : un utilisateur ne consulte jamais que ses
 * propres fils, et le serveur déduit son camp (parent ou praticien) de son
 * identité — l'app n'a pas à le déclarer, donc pas à mentir dessus.
 */
@Controller()
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get('me/conversations')
  list(@CurrentUser() user?: RequestUser): Promise<ConversationSummary[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.conversations.list(user.id);
  }

  /** Alimente la pastille de l'onglet Échanges. */
  @Get('me/conversations/unread')
  unread(@CurrentUser() user?: RequestUser): Promise<{ unread: number }> {
    if (!user) throw ApiException.unauthenticated();
    return this.conversations.unreadCount(user.id);
  }

  @Get('me/conversations/:id')
  thread(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<ConversationThread> {
    if (!user) throw ApiException.unauthenticated();
    return this.conversations.thread(id, user.id);
  }

  @Roles('PARENT', 'ADMIN')
  @Post('specialists/:id/conversation')
  open(
    @Param('id', ParseUUIDPipe) specialistId: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<ConversationThread> {
    if (!user) throw ApiException.unauthenticated();
    return this.conversations.openWith(specialistId, user.id);
  }

  @Post('me/conversations/:id/messages')
  sendMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendMessageSchema))
    body: ReturnType<typeof sendMessageSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<MessageDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.conversations.sendMessage(id, user.id, body);
  }

}
