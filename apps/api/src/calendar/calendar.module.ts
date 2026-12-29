import { Global, Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { ChildShareService } from './child-share.service';
import { GoogleCalendarService } from './google-calendar.service';
import { GoogleOAuthService } from './google-oauth.service';

/**
 * Global comme les notifications : la réservation, la confirmation et
 * l'annulation doivent pouvoir projeter dans l'agenda sans que chaque module
 * ait à importer celui-ci.
 */
@Global()
@Module({
  controllers: [CalendarController],
  providers: [CalendarService, ChildShareService, GoogleOAuthService, GoogleCalendarService],
  exports: [CalendarService, ChildShareService, GoogleOAuthService],
})
export class CalendarModule {}
