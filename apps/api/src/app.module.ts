import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { loadEnv } from './config/env';
import { PrismaModule } from './common/prisma.module';
import { StorageModule } from './common/storage.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { AuthModule } from './auth/auth.module';
import { SpecialistsModule } from './specialists/specialists.module';
import { FavoritesModule } from './favorites/favorites.module';
import { ChildrenModule } from './children/children.module';
import { ParentModule } from './parent/parent.module';
import { BookingModule } from './booking/booking.module';
import { ConversationsModule } from './conversations/conversations.module';
import { VerificationModule } from './verification/verification.module';
import { ModerationModule } from './moderation/moderation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AccessModule } from './access/access.module';
import { CalendarModule } from './calendar/calendar.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Un fichier .env manquant ou incomplet fait échouer le démarrage
      // plutôt que de laisser tourner une API mal configurée.
      validate: loadEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    // Les contrôles périodiques de l'annuaire vivent ici.
    ScheduleModule.forRoot(),
    PrismaModule,
    StorageModule,
    // Global : tout module métier peut prévenir l'autre partie.
    NotificationsModule,
    // Global : qui peut voir des coordonnées et réserver.
    AccessModule,
    // Global : projection des rendez-vous dans l'agenda Google.
    CalendarModule,
    AuthModule,
    SpecialistsModule,
    FavoritesModule,
    ChildrenModule,
    ParentModule,
    BookingModule,
    ConversationsModule,
    VerificationModule,
    ModerationModule,
  ],
  controllers: [HealthController],
  providers: [
    // Garde globale : toute route est authentifiée sauf @Public()/@OptionalAuth().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
