import { Module } from '@nestjs/common';
import { ParentModule } from '../parent/parent.module';
import { AppointmentsService } from './appointments.service';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { BookingController } from './booking.controller';
import { PracticeController } from './practice.controller';
import { PathwaysService } from './pathways.service';
import { PracticeService } from './practice.service';
import { RemindersService } from './reminders.service';
import { SlotsService } from './slots.service';

@Module({
  // `ParentModule` fournit la fiche du parent, que le praticien voit dès
  // qu'un rendez-vous les lie.
  imports: [ParentModule],
  controllers: [AvailabilityController, BookingController, PracticeController],
  providers: [
    AvailabilityService,
    SlotsService,
    AppointmentsService,
    PracticeService,
    RemindersService,
    PathwaysService,
  ],
  exports: [SlotsService, AppointmentsService, RemindersService, PathwaysService],
})
export class BookingModule {}
