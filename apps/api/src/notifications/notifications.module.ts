import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Global : chaque module métier notifie l'autre partie sans avoir à importer
 * ce module, et sans que l'on ait à répéter la déclaration partout.
 */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [MailService, NotificationsService],
  exports: [MailService, NotificationsService],
})
export class NotificationsModule {}
