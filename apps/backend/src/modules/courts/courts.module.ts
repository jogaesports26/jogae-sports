import { Module } from '@nestjs/common';
import { ReviewsModule } from '../engagement/reviews/reviews.module';
import { AuthModule } from '../identity/auth/auth.module';
import { CourtsController } from './courts.controller';
import { CourtsService } from './courts.service';
import { MaintenanceController } from './maintenance.controller';
import { MaintenanceService } from './maintenance.service';
import { PublicCourtService } from './public-court.service';

@Module({
  imports: [AuthModule, ReviewsModule],
  controllers: [CourtsController, MaintenanceController],
  providers: [CourtsService, MaintenanceService, PublicCourtService],
  exports: [CourtsService, PublicCourtService],
})
export class CourtsModule {}
