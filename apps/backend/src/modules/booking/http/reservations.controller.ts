import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/auth/guards/jwt-auth.guard';
import { AgendaService } from '../usecases/agenda.service';
import { OwnerBookingService } from '../usecases/owner-booking.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { RescheduleReservationDto } from './dto/reschedule-reservation.dto';
import { UpdateReservationStatusDto } from './dto/update-reservation-status.dto';
import { AgendaQueryDto } from './dto/agenda-query.dto';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';
import { Audit } from '../../audit/audit.decorator';

@Controller('courts/:courtId')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('booking:write')
export class ReservationsController {
  constructor(
    private readonly agenda: AgendaService,
    private readonly bookings: OwnerBookingService,
  ) {}

  @Get('agenda')
  @Can('agenda:read')
  getAgenda(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Query() query: AgendaQueryDto,
  ) {
    return this.agenda.getAgenda(courtId, tenant, query.weekStart);
  }

  @Post('reservations')
  create(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Body() dto: CreateReservationDto,
  ) {
    return this.bookings.create(courtId, tenant, dto);
  }

  @Audit('reservation.status', { values: ['status'] })
  @Patch('reservations/:id/status')
  updateStatus(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
    @Body() dto: UpdateReservationStatusDto,
  ) {
    return this.bookings.updateStatus(courtId, tenant, id, dto.status);
  }

  @Audit('reservation.reschedule', { values: ['startsAt', 'endsAt'] })
  @Patch('reservations/:id/reschedule')
  reschedule(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
    @Body() dto: RescheduleReservationDto,
  ) {
    return this.bookings.reschedule(courtId, tenant, id, dto);
  }

  @Audit('reservation.cancel')
  @Delete('reservations/:id')
  cancel(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
  ) {
    return this.bookings.cancel(courtId, tenant, id);
  }
}
