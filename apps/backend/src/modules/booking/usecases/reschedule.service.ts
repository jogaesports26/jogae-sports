import { BadRequestException, Injectable } from '@nestjs/common';
import { round2 } from '../../../shared/money';
import { CouponsService } from '../../catalog/coupons/coupons.service';
import {
  BookingRepository,
  type PricedReservation,
} from '../data/booking.repository';
import { applyDiscount } from '../domain/discount';
import { assertMaxDuration, assertMinDuration } from '../domain/duration';
import type { PeriodInput } from '../domain/inputs';

/** Remarcação, igual para o jogador e para o estabelecimento (só o preço muda de regra). */
@Injectable()
export class RescheduleService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly couponsService: CouponsService,
  ) {}

  async validateAndApplyReschedule(
    reservation: { id: string; courtId: string; startsAt: Date; endsAt: Date },
    court: { minBookingMinutes: number; maxBookingMinutes?: number | null },
    dto: PeriodInput,
    reprice: boolean,
  ) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    if (startsAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Não é possível reagendar para um horário no passado',
      );
    }

    // Os limites valem quando a duração muda: reserva antiga continua remarcável do mesmo tamanho.
    const sameDuration =
      endsAt.getTime() - startsAt.getTime() ===
      reservation.endsAt.getTime() - reservation.startsAt.getTime();
    if (!sameDuration) {
      assertMinDuration(court.minBookingMinutes, startsAt, endsAt);
      assertMaxDuration(court.maxBookingMinutes, startsAt, endsAt);
    }

    // Também recusa horário fora do funcionamento (sem faixa de preço).
    const basePrice = await this.bookings.calculatePrice(
      reservation.courtId,
      startsAt,
      endsAt,
    );

    await this.bookings.moveReservation(
      reservation,
      startsAt,
      endsAt,
      reprice
        ? (current) => this.repriceReservation(current, basePrice)
        : undefined,
    );

    return {
      startsAt,
      endsAt,
      oldStartsAt: reservation.startsAt,
      oldEndsAt: reservation.endsAt,
    };
  }

  /** Novo valor: preço do horário, menos o cupom já usado na reserva, mais os equipamentos. */
  private repriceReservation(current: PricedReservation, basePrice: number) {
    const discounted = current.coupon
      ? applyDiscount(this.couponsService, current.coupon, basePrice)
      : null;
    const equipment = current.equipmentItems.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.quantity,
      0,
    );
    return {
      priceSnapshot: round2((discounted?.finalPrice ?? basePrice) + equipment),
      discountAmount: discounted?.discountAmount ?? null,
    };
  }
}
