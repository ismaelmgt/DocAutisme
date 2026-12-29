import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import type { NotificationDto } from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

const markReadSchema = z.object({ ids: z.array(z.string().uuid()).optional() });

@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user?: RequestUser): Promise<NotificationDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.notifications.list(user.id);
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user?: RequestUser): Promise<{ count: number }> {
    if (!user) throw ApiException.unauthenticated();
    return { count: await this.notifications.unreadCount(user.id) };
  }

  /** Ouvrir une notification la retire du centre. Sans `ids`, on vide tout. */
  @Post('dismiss')
  async dismiss(
    @Body(new ZodValidationPipe(markReadSchema)) body: { ids?: string[] },
    @CurrentUser() user?: RequestUser,
  ): Promise<{ dismissed: number }> {
    if (!user) throw ApiException.unauthenticated();
    return { dismissed: await this.notifications.dismiss(user.id, body.ids) };
  }

  @Post('read')
  async markRead(
    @Body(new ZodValidationPipe(markReadSchema)) body: { ids?: string[] },
    @CurrentUser() user?: RequestUser,
  ): Promise<{ read: number }> {
    if (!user) throw ApiException.unauthenticated();
    return { read: await this.notifications.markRead(user.id, body.ids) };
  }
}
