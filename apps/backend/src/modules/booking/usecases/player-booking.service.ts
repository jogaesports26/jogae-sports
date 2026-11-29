import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { CouponsService } from '../../catalog/coupons/coupons.service';
import { ReservationEquipmentItemDto } from '../../catalog/equipment/dto/reservation-equipment-item.dto';
import { EquipmentService } from '../../catalog/equipment/equipment.service';
import { lockCourt } from '../../courts/data/lock-court';
import { PublicCourtService } from '../../courts/public-court.service';
import { WaitlistService } from '../../engagement/waitlist/waitlist.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ensureCustomer } from '../../customers/customer-record';
import { assertAcceptingBookings } from '../../tenancy/assert-accepting-bookings';
import { BookingRepository } from '../data/booking.repository';
import { applyDiscount } from '../domain/discount';
import { assertMaxDuration, assertMinDuration } from '../domain/duration';
import { CANCELLATION_MIN_NOTICE_MS } from '../domain/policy';
import { RescheduleReservationDto } from '../http/dto/reschedule-reservation.dto';
import { RescheduleService } from './reschedule.service';

/** O que o jogador faz com as próprias reservas. */
@Injectable()
export class PlayerBookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publicCourts: PublicCourtService,
    private readonly bookings: BookingRepository,
    private readonly rescheduling: RescheduleService,
    private readonly notificationsService: NotificationsService,
    private readonly waitlistService: WaitlistService,
    private readonly couponsService: CouponsService,
    private readonly equipmentService: EquipmentService,
  ) {}

  async createForPlayer(
    courtId: string,
    playerId: string,
    startsAtIso: string,
    endsAtIso: string,
    couponCode?: string,
    equipmentItems?: ReservationEquipmentItemDto[],
  ) {
    const court = await this.publicCourts.getPublicCourt(courtId);

    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
    });
    if (!player) {
      throw new UnauthorizedException('Sessão do jogador expirada');
    }

    const startsAt = new Date(startsAtIso);
    const endsAt = new Date(endsAtIso);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    if (startsAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Não é possível reservar um horário no passado',
      );
    }

    assertMinDuration(court.minBookingMinutes, startsAt, endsAt);
    assertMaxDuration(court.maxBookingMinutes, startsAt, endsAt);

    const basePrice = await this.bookings.calculatePrice(
      courtId,
      startsAt,
      endsAt,
    );

    let couponId: string | undefined;
    let discountAmount: number | undefined;
    let priceSnapshot = basePrice;

    if (couponCode) {
      const coupon = await this.couponsService.validateForCourt(
        courtId,
        couponCode,
      );
      ({
        couponId,
        discountAmount,
        finalPrice: priceSnapshot,
      } = applyDiscount(this.couponsService, coupon, basePrice));
    }

    const { total: equipmentTotal, records: equipmentRecords } =
      await this.equipmentService.resolveForCourt(courtId, equipmentItems);
    priceSnapshot = Math.round((priceSnapshot + equipmentTotal) * 100) / 100;

    const { organizationId, status } =
      await this.bookings.organizationOf(courtId);
    assertAcceptingBookings(status);

    const reservation = await this.prisma.$transaction(async (tx) => {
      // Trava a quadra: a conferência de conflito e a gravação acontecem sem concorrência.
      await lockCourt(tx, courtId);
      await this.bookings.assertNoConflict(tx, courtId, startsAt, endsAt);
      if (couponId) {
        await this.bookings.redeemCoupon(tx, couponId);
      }

      const customerId = await ensureCustomer(tx, {
        organizationId,
        phone: player.phone,
        name: player.name,
        playerId,
      });

      return tx.reservation.create({
        data: {
          customerId,
          organizationId,
          courtId,
          playerId,
          startsAt,
          endsAt,
          priceSnapshot,
          couponId,
          discountAmount,
          equipmentItems: {
            create: equipmentRecords,
          },
        },
        include: { equipmentItems: true },
      });
    });

    await this.notificationsService.notifyReservationConfirmed(
      player.phone,
      court.name,
      startsAt,
      endsAt,
    );

    return reservation;
  }

  async cancelForPlayer(playerId: string, reservationId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: {
        court: { select: { name: true } },
        player: { select: { phone: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível cancelar reservas confirmadas',
      );
    }

    if (
      reservation.startsAt.getTime() - Date.now() <
      CANCELLATION_MIN_NOTICE_MS
    ) {
      throw new BadRequestException(
        'Só é possível cancelar até 2 horas antes do horário reservado',
      );
    }

    const updated = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    if (reservation.player) {
      await this.notificationsService.notifyReservationCancelled(
        reservation.player.phone,
        reservation.court.name,
        reservation.startsAt,
        reservation.endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      reservation.courtId,
      reservation.startsAt,
      reservation.endsAt,
    );

    return updated;
  }

  async rescheduleForPlayer(
    playerId: string,
    reservationId: string,
    dto: RescheduleReservationDto,
  ) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: {
        court: { select: { name: true } },
        player: { select: { phone: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível reagendar reservas confirmadas',
      );
    }

    if (
      reservation.startsAt.getTime() - Date.now() <
      CANCELLATION_MIN_NOTICE_MS
    ) {
      throw new BadRequestException(
        'Só é possível reagendar até 2 horas antes do horário reservado',
      );
    }

    const court = await this.publicCourts.getPublicCourt(reservation.courtId);

    assertAcceptingBookings(
      (await this.bookings.organizationOf(reservation.courtId)).status,
    );

    // Quem remarca é o jogador: o valor acompanha o novo horário.
    const { startsAt, endsAt, oldStartsAt, oldEndsAt } =
      await this.rescheduling.validateAndApplyReschedule(
        reservation,
        court,
        dto,
        true,
      );

    if (reservation.player) {
      await this.notificationsService.notifyReservationRescheduled(
        reservation.player.phone,
        reservation.court.name,
        startsAt,
        endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      reservation.courtId,
      oldStartsAt,
      oldEndsAt,
    );

    return this.prisma.reservation.findUnique({ where: { id: reservationId } });
  }

  async getPlayerReservations(playerId: string) {
    const reservations = await this.prisma.reservation.findMany({
      where: { playerId },
      include: {
        court: {
          select: {
            id: true,
            name: true,
            establishment: { select: { name: true, slug: true } },
          },
        },
        review: { select: { id: true, rating: true, comment: true } },
        equipmentItems: true,
      },
      orderBy: { startsAt: 'desc' },
    });

    return reservations.map(({ court, ...reservation }) => ({
      ...reservation,
      court: {
        id: court.id,
        name: court.name,
        // O nome `owner` é o que o front espera.
        owner: {
          establishmentName: court.establishment?.name ?? null,
          establishmentSlug: court.establishment?.slug ?? null,
        },
      },
    }));
  }
}
