import { Module } from '@nestjs/common';
import { ReviewsModule } from '../engagement/reviews/reviews.module';
import {
  PublicEstablishmentController,
  PublicStatsController,
} from './public-establishment.controller';
import { StorefrontService } from './storefront.service';

@Module({
  imports: [ReviewsModule],
  controllers: [PublicEstablishmentController, PublicStatsController],
  providers: [StorefrontService],
})
export class StorefrontModule {}
