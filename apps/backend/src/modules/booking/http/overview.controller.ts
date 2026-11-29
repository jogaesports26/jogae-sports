import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/auth/guards/jwt-auth.guard';
import { AgendaService } from '../usecases/agenda.service';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';

@Controller('reservations')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('agenda:read')
export class OverviewController {
  constructor(private readonly agenda: AgendaService) {}

  @Get('today')
  getToday(@CurrentTenant() tenant: Tenant) {
    return this.agenda.getTodayReservations(tenant);
  }

  @Get('by-code/:code')
  findByCode(@CurrentTenant() tenant: Tenant, @Param('code') code: string) {
    return this.agenda.findByCode(tenant, code);
  }

  @Get('courts-week-summary')
  getCourtsWeekSummary(@CurrentTenant() tenant: Tenant) {
    return this.agenda.getCourtsWeekSummary(tenant);
  }
}
