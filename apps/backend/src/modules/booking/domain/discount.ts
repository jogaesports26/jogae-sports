import type { Coupon } from '@prisma/client';
import type { CouponsService } from '../../catalog/coupons/coupons.service';

/** Preço depois do cupom. */
export function applyDiscount(
  coupons: CouponsService,
  coupon: Coupon,
  basePrice: number,
) {
  const discountAmount = coupons.computeDiscount(coupon, basePrice);

  return {
    couponId: coupon.id,
    discountAmount,
    finalPrice: Math.round((basePrice - discountAmount) * 100) / 100,
  };
}
