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
import { JwtAuthGuard } from '../identity/auth/guards/jwt-auth.guard';
import { CreateMaintenanceBlockDto } from './dto/create-maintenance-block.dto';
import { UpdateMaintenanceBlockDto } from './dto/update-maintenance-block.dto';
import { MaintenanceService } from './maintenance.service';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { Tenant } from '../tenancy/tenant';
import { Can } from '../tenancy/can.decorator';
import { PermissionsGuard } from '../tenancy/permissions.guard';

@Controller('courts/:courtId')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('booking:write')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Post('maintenance-blocks')
  createBlock(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Body() dto: CreateMaintenanceBlockDto,
  ) {
    return this.maintenance.createMaintenanceBlock(courtId, tenant, dto);
  }

  @Delete('maintenance-blocks/:id')
  removeBlock(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
  ) {
    return this.maintenance.removeMaintenanceBlock(courtId, tenant, id);
  }

  @Get('maintenance-blocks')
  @Can('agenda:read')
  listMaintenanceHistory(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
  ) {
    return this.maintenance.listMaintenanceHistory(courtId, tenant);
  }

  @Patch('maintenance-blocks/:id')
  updateBlock(
    @CurrentTenant() tenant: Tenant,
    @Param('courtId') courtId: string,
    @Param('id') id: string,
    @Body() dto: UpdateMaintenanceBlockDto,
  ) {
    return this.maintenance.updateMaintenanceBlock(courtId, tenant, id, dto);
  }
}
