import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  JwtAuthGuard,
  type AuthenticatedUser,
} from '../../identity/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/auth/guards/roles.guard';
import { Roles } from '../../identity/auth/decorators/roles.decorator';
import { CurrentUser } from '../../identity/auth/decorators/current-user.decorator';
import { PlayerBookingService } from '../usecases/player-booking.service';
import { CreatePlayerReservationDto } from './dto/create-player-reservation.dto';
import { RescheduleReservationDto } from './dto/reschedule-reservation.dto';
import { Audit } from '../../audit/audit.decorator';
import { CrossTenant } from '../../../shared/database/cross-tenant.decorator';

@CrossTenant()
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('PLAYER')
export class PlayerReservationsController {
  constructor(private readonly bookings: PlayerBookingService) {}

  @Post('public/courts/:courtId/reservations')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courtId') courtId: string,
    @Body() dto: CreatePlayerReservationDto,
  ) {
    return this.bookings.createForPlayer(
      courtId,
      user.sub,
      dto.startsAt,
      dto.endsAt,
      dto.couponCode,
      dto.equipmentItems,
    );
  }

  @Get('me/reservations')
  myReservations(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.getPlayerReservations(user.sub);
  }

  @Audit('reservation.reschedule', { values: ['startsAt', 'endsAt'] })
  @Patch('me/reservations/:id/reschedule')
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RescheduleReservationDto,
  ) {
    return this.bookings.rescheduleForPlayer(user.sub, id, dto);
  }

  @Audit('reservation.cancel')
  @Delete('me/reservations/:id')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.cancelForPlayer(user.sub, id);
  }
}
