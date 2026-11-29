import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { CouponsService } from '../../catalog/coupons/coupons.service';
import { EquipmentService } from '../../catalog/equipment/equipment.service';
import { InstructorsService } from '../../catalog/instructors/instructors.service';
import { CourtsService } from '../../courts/courts.service';
import { lockCourt } from '../../courts/data/lock-court';
import { WaitlistService } from '../../engagement/waitlist/waitlist.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ensureCustomer } from '../../customers/customer-record';
import { BookingRepository } from '../data/booking.repository';
import { applyDiscount } from '../domain/discount';
import { assertMaxDuration, assertMinDuration } from '../domain/duration';
import { CANCELLATION_MIN_NOTICE_MS } from '../domain/policy';
import { CreateReservationDto } from '../http/dto/create-reservation.dto';
import { RescheduleReservationDto } from '../http/dto/reschedule-reservation.dto';
import { RescheduleService } from './reschedule.service';
import type { Tenant } from '../../tenancy/tenant';

/** O que o estabelecimento faz com as reservas das próprias quadras. */
@Injectable()
export class OwnerBookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtsService: CourtsService,
    private readonly bookings: BookingRepository,
    private readonly rescheduling: RescheduleService,
    private readonly notificationsService: NotificationsService,
    private readonly waitlistService: WaitlistService,
    private readonly instructorsService: InstructorsService,
    private readonly couponsService: CouponsService,
    private readonly equipmentService: EquipmentService,
  ) {}

  async create(courtId: string, tenant: Tenant, dto: CreateReservationDto) {
    const court = await this.courtsService.findOneOrThrow(courtId, tenant);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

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

    if (dto.instructorId) {
      await this.instructorsService.findOneOrThrow(dto.instructorId, tenant);
    }

    let couponId: string | undefined;
    let discountAmount: number | undefined;
    let priceSnapshot = basePrice;

    if (dto.couponCode) {
      const coupon = await this.couponsService.validateForOrganization(
        tenant.organizationId,
        dto.couponCode,
      );
      ({
        couponId,
        discountAmount,
        finalPrice: priceSnapshot,
      } = applyDiscount(this.couponsService, coupon, basePrice));
    }

    const { total: equipmentTotal, records: equipmentRecords } =
      await this.equipmentService.resolveForEstablishment(
        tenant.establishmentId,
        dto.equipmentItems,
        courtId,
      );
    priceSnapshot = Math.round((priceSnapshot + equipmentTotal) * 100) / 100;

    const reservation = await this.prisma.$transaction(async (tx) => {
      // Trava a quadra: a conferência de conflito e a gravação acontecem sem concorrência.
      await lockCourt(tx, courtId);
      await this.bookings.assertNoConflict(tx, courtId, startsAt, endsAt);
      if (couponId) {
        await this.bookings.redeemCoupon(tx, couponId);
      }

      const customerId = await ensureCustomer(tx, {
        organizationId: tenant.organizationId,
        phone: dto.guestPhone,
        name: dto.guestName,
      });

      return tx.reservation.create({
        data: {
          customerId,
          // A quadra já foi conferida como sendo desta unidade.
          organizationId: tenant.organizationId,
          courtId,
          guestName: dto.guestName,
          guestPhone: dto.guestPhone,
          startsAt,
          endsAt,
          priceSnapshot,
          instructorId: dto.instructorId,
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
      dto.guestPhone,
      court.name,
      startsAt,
      endsAt,
    );

    return reservation;
  }

  async cancel(courtId: string, tenant: Tenant, reservationId: string) {
    const court = await this.courtsService.findOneOrThrow(courtId, tenant);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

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

    const phone = reservation.player?.phone ?? reservation.guestPhone;
    if (phone) {
      await this.notificationsService.notifyReservationCancelled(
        phone,
        court.name,
        reservation.startsAt,
        reservation.endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      courtId,
      reservation.startsAt,
      reservation.endsAt,
    );

    return updated;
  }

  async reschedule(
    courtId: string,
    tenant: Tenant,
    reservationId: string,
    dto: RescheduleReservationDto,
  ) {
    const court = await this.courtsService.findOneOrThrow(courtId, tenant);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível reagendar reservas confirmadas',
      );
    }

    // O estabelecimento remarca mantendo o valor combinado.
    const { startsAt, endsAt, oldStartsAt, oldEndsAt } =
      await this.rescheduling.validateAndApplyReschedule(
        reservation,
        court,
        dto,
        false,
      );

    const phone = reservation.player?.phone ?? reservation.guestPhone;
    if (phone) {
      await this.notificationsService.notifyReservationRescheduled(
        phone,
        court.name,
        startsAt,
        endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      courtId,
      oldStartsAt,
      oldEndsAt,
    );

    return this.prisma.reservation.findUnique({ where: { id: reservationId } });
  }

  async updateStatus(
    courtId: string,
    tenant: Tenant,
    reservationId: string,
    status: 'COMPLETED' | 'NO_SHOW',
  ) {
    await this.courtsService.findOneOrThrow(courtId, tenant);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só reservas confirmadas podem ter o status atualizado',
      );
    }

    // "Concluída" e "falta" só fazem sentido depois que o horário começou.
    if (reservation.startsAt.getTime() > Date.now()) {
      throw new BadRequestException(
        'Só é possível marcar como concluída ou falta uma reserva que já começou',
      );
    }

    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status },
    });
  }

  private async findReservationOrThrow(courtId: string, reservationId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, courtId },
      include: { player: { select: { phone: true } } },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    return reservation;
  }
}
