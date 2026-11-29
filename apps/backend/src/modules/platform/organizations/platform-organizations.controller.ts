import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentPlatformAdmin,
  PlatformAuthGuard,
} from '../auth/guards/platform-auth.guard';
import { PlatformEnabledGuard } from '../auth/guards/platform-enabled.guard';
import type { PlatformSession } from '../auth/platform-auth.service';
import { PlatformPeriodDto } from '../metrics/dto/platform-query.dto';
import { OrganizationStatusDto } from './dto/organization-status.dto';
import { PlatformOrganizationsService } from './platform-organizations.service';

@Controller('platform/organizations/:id')
@UseGuards(PlatformEnabledGuard, PlatformAuthGuard)
export class PlatformOrganizationsController {
  constructor(private readonly organizations: PlatformOrganizationsService) {}

  @Get()
  detail(@Param('id') id: string, @Query() query: PlatformPeriodDto) {
    return this.organizations.detail(id, query.dias);
  }

  @Get('history')
  history(@Param('id') id: string) {
    return this.organizations.history(id);
  }

  @Post('suspend')
  @HttpCode(HttpStatus.OK)
  suspend(
    @CurrentPlatformAdmin() admin: PlatformSession,
    @Param('id') id: string,
    @Body() dto: OrganizationStatusDto,
  ) {
    return this.organizations.setStatus(admin, id, 'SUSPENDED', dto.reason);
  }

  @Post('activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @CurrentPlatformAdmin() admin: PlatformSession,
    @Param('id') id: string,
    @Body() dto: OrganizationStatusDto,
  ) {
    return this.organizations.setStatus(admin, id, 'ACTIVE', dto.reason);
  }
}
