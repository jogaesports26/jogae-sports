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
import { CurrentUser } from '../../identity/auth/decorators/current-user.decorator';
import {
  JwtAuthGuard,
  type AuthenticatedUser,
} from '../../identity/auth/guards/jwt-auth.guard';
import { StaffService } from './staff.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { CurrentTenant } from '../current-tenant.decorator';
import type { Tenant } from '../tenant';
import { Can } from '../can.decorator';
import { PermissionsGuard } from '../permissions.guard';
import { Audit } from '../../audit/audit.decorator';

@Controller('staff')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('team:manage')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  findAll(@CurrentTenant() tenant: Tenant) {
    return this.staffService.findAll(tenant);
  }

  @Audit('staff.create', { values: ['permission'] })
  @Post()
  create(@CurrentTenant() tenant: Tenant, @Body() dto: CreateStaffDto) {
    return this.staffService.create(tenant, dto);
  }

  @Audit('staff.update', {
    values: ['permission', 'active'],
    fieldNames: true,
  })
  @Patch(':id')
  update(
    @CurrentTenant() tenant: Tenant,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.staffService.update(tenant, user.sub, id, dto);
  }

  @Audit('staff.deactivate')
  @Delete(':id')
  remove(
    @CurrentTenant() tenant: Tenant,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.staffService.remove(tenant, user.sub, id);
  }
}
