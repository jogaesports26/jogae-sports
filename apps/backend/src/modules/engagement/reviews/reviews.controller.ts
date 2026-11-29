import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  JwtAuthGuard,
  type AuthenticatedUser,
} from '../../identity/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/auth/guards/roles.guard';
import { Roles } from '../../identity/auth/decorators/roles.decorator';
import { CurrentUser } from '../../identity/auth/decorators/current-user.decorator';
import { ReviewsService } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { ReplyReviewDto } from './dto/reply-review.dto';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';
import { CrossTenant } from '../../../shared/database/cross-tenant.decorator';

@Controller()
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @CrossTenant()
  @Post('me/reservations/:id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PLAYER')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') reservationId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewsService.createForPlayer(user.sub, reservationId, dto);
  }

  @CrossTenant()
  @Get('public/courts/:id/reviews')
  list(@Param('id') courtId: string) {
    return this.reviewsService.listForCourt(courtId);
  }

  @Get('reviews')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  listForOwner(@CurrentTenant() tenant: Tenant) {
    return this.reviewsService.listForOwner(tenant);
  }

  @Patch('reviews/:id/reply')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  reply(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: ReplyReviewDto,
  ) {
    return this.reviewsService.replyAsOwner(tenant, id, dto);
  }
}
