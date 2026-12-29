import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { ModerationModule } from '../moderation/moderation.module';
import { SpecialistsController } from './specialists.controller';
import { SpecialistsService } from './specialists.service';
import { PractitionerSubscriptionController } from './subscription.controller';
import { PractitionerSubscriptionService } from './subscription.service';

@Module({
  // `BookingModule` fournit le calcul des créneaux : l'annuaire annonce la
  // prochaine disponibilité réelle, et non une colonne que rien n'alimente.
  imports: [ModerationModule, BookingModule],
  controllers: [SpecialistsController, PractitionerSubscriptionController],
  providers: [SpecialistsService, PractitionerSubscriptionService],
  exports: [SpecialistsService],
})
export class SpecialistsModule {}
