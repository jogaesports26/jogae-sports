import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/auth/guards/jwt-auth.guard';
import { WaitlistService } from './waitlist.service';
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';
import { CrossTenant } from '../../../shared/database/cross-tenant.decorator';

@Controller()
export class WaitlistController {
  constructor(private readonly waitlistService: WaitlistService) {}

  @CrossTenant()
  @Post('public/courts/:courtId/waitlist')
  join(@Param('courtId') courtId: string, @Body() dto: JoinWaitlistDto) {
    return this.waitlistService.join(courtId, dto);
  }

  @Get('courts/:courtId/waitlist')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('agenda:read')
  list(@CurrentTenant() tenant: Tenant, @Param('courtId') courtId: string) {
    return this.waitlistService.listForOwner(courtId, tenant);
  }

  @Delete('courts/:courtId/waitlist/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('booking:write')
  remove(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
  ) {
    return this.waitlistService.remove(courtId, tenant, id);
  }
}
