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
import { JwtAuthGuard } from '../../identity/auth/guards/jwt-auth.guard';
import { CouponsService } from './coupons.service';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';
import { Audit } from '../../audit/audit.decorator';

@Controller('coupons')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('establishment:manage')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  @Get()
  findAll(@CurrentTenant() tenant: Tenant) {
    return this.couponsService.findAllByOwner(tenant);
  }

  @Audit('coupon.create', {
    values: [
      'code',
      'discountType',
      'discountValue',
      'usageLimit',
      'validUntil',
    ],
  })
  @Post()
  create(@CurrentTenant() tenant: Tenant, @Body() dto: CreateCouponDto) {
    return this.couponsService.create(tenant, dto);
  }

  @Audit('coupon.update', { values: ['active', 'usageLimit', 'validUntil'] })
  @Patch(':id')
  update(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpdateCouponDto,
  ) {
    return this.couponsService.update(tenant, id, dto);
  }

  @Audit('coupon.delete')
  @Delete(':id')
  remove(@CurrentTenant() tenant: Tenant, @Param('id') id: string) {
    return this.couponsService.remove(tenant, id);
  }
}
