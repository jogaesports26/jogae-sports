import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PlatformAuthGuard } from '../auth/guards/platform-auth.guard';
import { PlatformEnabledGuard } from '../auth/guards/platform-enabled.guard';
import {
  ListOrganizationsDto,
  PlatformPeriodDto,
} from './dto/platform-query.dto';
import { PlatformMetricsService } from './platform-metrics.service';

@Controller('platform')
@UseGuards(PlatformEnabledGuard, PlatformAuthGuard)
export class PlatformMetricsController {
  constructor(private readonly metrics: PlatformMetricsService) {}

  @Get('overview')
  overview(@Query() query: PlatformPeriodDto) {
    return this.metrics.overview(query);
  }

  @Get('organizations')
  organizations(@Query() query: ListOrganizationsDto) {
    return this.metrics.organizations(query);
  }
}
