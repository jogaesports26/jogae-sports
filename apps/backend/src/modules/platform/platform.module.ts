import { Module } from '@nestjs/common';
import { PlatformAuthGuard } from './auth/guards/platform-auth.guard';
import { PlatformAuthController } from './auth/platform-auth.controller';
import { PlatformAuthService } from './auth/platform-auth.service';
import { PlatformMetricsController } from './metrics/platform-metrics.controller';
import { PlatformMetricsRepository } from './metrics/platform-metrics.repository';
import { PlatformMetricsService } from './metrics/platform-metrics.service';
import { PlatformOrganizationsController } from './organizations/platform-organizations.controller';
import { PlatformOrganizationsService } from './organizations/platform-organizations.service';

/** Área de quem opera o Jogaê (`/platform`). */
@Module({
  controllers: [
    PlatformAuthController,
    PlatformMetricsController,
    PlatformOrganizationsController,
  ],
  providers: [
    PlatformAuthService,
    PlatformAuthGuard,
    PlatformMetricsRepository,
    PlatformMetricsService,
    PlatformOrganizationsService,
  ],
})
export class PlatformModule {}
