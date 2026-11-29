import { Module } from '@nestjs/common';
import { CouponsModule } from '../catalog/coupons/coupons.module';
import { EquipmentModule } from '../catalog/equipment/equipment.module';
import { InstructorsModule } from '../catalog/instructors/instructors.module';
import { CourtsModule } from '../courts/courts.module';
import { WaitlistModule } from '../engagement/waitlist/waitlist.module';
import { AuthModule } from '../identity/auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AgendaRepository } from './data/agenda.repository';
import { BookingRepository } from './data/booking.repository';
import { OverviewController } from './http/overview.controller';
import { PlayerReservationsController } from './http/player-reservations.controller';
import { PublicCourtsController } from './http/public-courts.controller';
import { ReservationsController } from './http/reservations.controller';
import { AgendaService } from './usecases/agenda.service';
import { AvailabilityService } from './usecases/availability.service';
import { OwnerBookingService } from './usecases/owner-booking.service';
import { PlayerBookingService } from './usecases/player-booking.service';
import { RescheduleService } from './usecases/reschedule.service';

@Module({
  imports: [
    AuthModule,
    CourtsModule,
    NotificationsModule,
    WaitlistModule,
    InstructorsModule,
    CouponsModule,
    EquipmentModule,
  ],
  controllers: [
    ReservationsController,
    OverviewController,
    PublicCourtsController,
    PlayerReservationsController,
  ],
  providers: [
    BookingRepository,
    AgendaRepository,
    AgendaService,
    AvailabilityService,
    RescheduleService,
    OwnerBookingService,
    PlayerBookingService,
  ],
  // O assistente consulta horários livres pelo mesmo caminho da reserva.
  exports: [AvailabilityService],
})
export class BookingModule {}
