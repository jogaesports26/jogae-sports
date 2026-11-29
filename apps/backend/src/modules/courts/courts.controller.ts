import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../identity/auth/guards/jwt-auth.guard';
import { CourtsService } from './courts.service';
import { CreateCourtDto } from './dto/create-court.dto';
import { UpdateCourtDto } from './dto/update-court.dto';
import { UpsertPriceRulesDto } from './dto/upsert-price-rule.dto';
import { UpsertRecurringMaintenanceBlocksDto } from './dto/upsert-recurring-maintenance-block.dto';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { Tenant } from '../tenancy/tenant';
import { Can } from '../tenancy/can.decorator';
import { PermissionsGuard } from '../tenancy/permissions.guard';
import { Audit } from '../audit/audit.decorator';

@Controller('courts')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('establishment:manage')
export class CourtsController {
  constructor(private readonly courtsService: CourtsService) {}

  @Get()
  @Can('agenda:read')
  findAll(@CurrentTenant() tenant: Tenant) {
    return this.courtsService.findAllByOwner(tenant);
  }

  @Audit('court.create', { values: ['name'] })
  @Post()
  create(@CurrentTenant() tenant: Tenant, @Body() dto: CreateCourtDto) {
    return this.courtsService.create(tenant, dto);
  }

  @Get(':id')
  @Can('agenda:read')
  findOne(@CurrentTenant() tenant: Tenant, @Param('id') id: string) {
    return this.courtsService.findOneOrThrow(id, tenant);
  }

  @Audit('court.update', { values: ['name', 'active'], fieldNames: true })
  @Patch(':id')
  update(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpdateCourtDto,
  ) {
    return this.courtsService.update(id, tenant, dto);
  }

  @Audit('court.deactivate')
  @Delete(':id')
  remove(@CurrentTenant() tenant: Tenant, @Param('id') id: string) {
    return this.courtsService.remove(id, tenant);
  }

  @Audit('court.prices', { values: ['rules'] })
  @Put(':id/price-rules')
  replacePriceRules(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpsertPriceRulesDto,
  ) {
    return this.courtsService.replacePriceRules(id, tenant, dto);
  }

  @Audit('court.weekly-blocks', { values: ['blocks'] })
  @Put(':id/recurring-maintenance-blocks')
  replaceRecurringMaintenanceBlocks(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpsertRecurringMaintenanceBlocksDto,
  ) {
    return this.courtsService.replaceRecurringMaintenanceBlocks(
      id,
      tenant,
      dto,
    );
  }
}
