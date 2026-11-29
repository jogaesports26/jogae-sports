import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Coupon, Prisma, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service';
import { lockCourt } from '../../courts/data/lock-court';
import { ensureCustomer } from '../../customers/customer-record';
import {
  assertSameDay,
  priceForPeriod,
  toMinutesSinceMidnight,
} from '../domain/price';
import { maintenanceOverlapping, reservationsOverlapping } from './occupancy';

const WITH_COURT_AND_PHONE = {
  court: { select: { name: true } },
  player: { select: { phone: true } },
} as const;

export type NewReservation = Omit<
  Prisma.ReservationUncheckedCreateInput,
  'customerId' | 'equipmentItems' | 'startsAt' | 'endsAt'
> & { startsAt: Date; endsAt: Date };

/** O que já está gravado na reserva e entra na conta do novo preço. */
export type PricedReservation = {
  coupon: Coupon | null;
  equipmentItems: { unitPrice: Prisma.Decimal; quantity: number }[];
};

/** Consultas e gravações de uma reserva. As leituras de agenda ficam em AgendaRepository. */
@Injectable()
export class BookingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Cliente dono da quadra: a reserva grava junto, e o banco confere. */
  async organizationOf(courtId: string) {
    const court = await this.prisma.court.findUniqueOrThrow({
      where: { id: courtId },
      select: {
        organizationId: true,
        establishment: {
          select: { organization: { select: { status: true } } },
        },
      },
    });
    return {
      organizationId: court.organizationId,
      status: court.establishment?.organization.status,
    };
  }

  /** Preço do horário pelas faixas da quadra; recusa o que está fora do funcionamento. */
  async calculatePrice(
    courtId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<number> {
    assertSameDay(startsAt, endsAt);

    const rules = await this.prisma.priceRule.findMany({
      where: { courtId, dayOfWeek: startsAt.getDay() },
      orderBy: { startMinute: 'asc' },
    });

    return priceForPeriod(
      rules,
      toMinutesSinceMidnight(startsAt),
      toMinutesSinceMidnight(endsAt),
    );
  }

  findPlayer(playerId: string) {
    return this.prisma.player.findUnique({ where: { id: playerId } });
  }

  findById(reservationId: string) {
    return this.prisma.reservation.findUnique({ where: { id: reservationId } });
  }

  /** Reserva do próprio jogador, ou nada. */
  findOfPlayer(playerId: string, reservationId: string) {
    return this.prisma.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: WITH_COURT_AND_PHONE,
    });
  }

  /** Reserva daquela quadra, ou nada. Quem chama confere antes que a quadra é da unidade. */
  findOfCourt(courtId: string, reservationId: string) {
    return this.prisma.reservation.findFirst({
      where: { id: reservationId, courtId },
      include: { player: { select: { phone: true } } },
    });
  }

  /**
   * Grava a reserva de uma vez: trava a quadra, confere o conflito, conta o uso do cupom e
   * liga a reserva à ficha do cliente. Se qualquer passo falhar, nada fica gravado.
   */
  createReservation(
    reservation: NewReservation,
    customer: { phone: string; name?: string | null; playerId?: string },
    equipment: Prisma.ReservationEquipmentUncheckedCreateWithoutReservationInput[],
  ) {
    const { courtId, organizationId, startsAt, endsAt, couponId } = reservation;
    return this.prisma.$transaction(async (tx) => {
      // Trava a quadra: a conferência de conflito e a gravação acontecem sem concorrência.
      await lockCourt(tx, courtId);
      await this.assertNoConflict(tx, courtId, startsAt, endsAt);
      if (couponId) {
        await this.redeemCoupon(tx, couponId);
      }

      const customerId = await ensureCustomer(tx, {
        organizationId,
        ...customer,
      });

      return tx.reservation.create({
        data: {
          ...reservation,
          customerId,
          equipmentItems: { create: equipment },
        },
        include: { equipmentItems: true },
      });
    });
  }

  /**
   * Troca o horário com a quadra travada. `reprice`, quando informado, calcula o novo
   * valor a partir do cupom e dos equipamentos já gravados.
   */
  async moveReservation(
    reservation: { id: string; courtId: string },
    startsAt: Date,
    endsAt: Date,
    reprice?: (current: PricedReservation) => {
      priceSnapshot: number;
      discountAmount: number | null;
    },
  ) {
    await this.prisma.$transaction(async (tx) => {
      await lockCourt(tx, reservation.courtId);
      await this.assertNoConflict(
        tx,
        reservation.courtId,
        startsAt,
        endsAt,
        reservation.id,
      );
      const price = reprice
        ? reprice(
            await tx.reservation.findUniqueOrThrow({
              where: { id: reservation.id },
              select: {
                coupon: true,
                equipmentItems: {
                  select: { unitPrice: true, quantity: true },
                },
              },
            }),
          )
        : {};
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          startsAt,
          endsAt,
          // O lembrete precisa ser enviado de novo para o novo horário.
          reminderSentAt: null,
          ...price,
        },
      });
    });
  }

  markCancelled(reservationId: string) {
    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
  }

  setStatus(reservationId: string, status: ReservationStatus) {
    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status },
    });
  }

  async assertNoConflict(
    db: Prisma.TransactionClient,
    courtId: string,
    startsAt: Date,
    endsAt: Date,
    excludeReservationId?: string,
  ) {
    const overlappingReservation = await db.reservation.findFirst({
      where: {
        courtId,
        ...reservationsOverlapping(startsAt, endsAt),
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      },
    });

    if (overlappingReservation) {
      throw new ConflictException('Já existe uma reserva nesse horário');
    }

    const overlappingBlock = await db.maintenanceBlock.findFirst({
      where: { courtId, ...maintenanceOverlapping(startsAt, endsAt) },
    });

    if (overlappingBlock) {
      throw new ConflictException(
        'Esse horário está bloqueado para manutenção',
      );
    }

    const dayOfWeek = startsAt.getDay();
    const startMinute = toMinutesSinceMidnight(startsAt);
    const endMinute = toMinutesSinceMidnight(endsAt);

    const overlappingRecurringBlock =
      await db.recurringMaintenanceBlock.findFirst({
        where: {
          courtId,
          dayOfWeek,
          startMinute: { lt: endMinute },
          endMinute: { gt: startMinute },
        },
      });

    if (overlappingRecurringBlock) {
      throw new ConflictException(
        'Esse horário está bloqueado para manutenção',
      );
    }
  }

  /** Conta o uso do cupom só se ainda houver saldo (atômico, mesmo entre quadras diferentes). */
  async redeemCoupon(tx: Prisma.TransactionClient, couponId: string) {
    const updated = await tx.$executeRaw`
      UPDATE "Coupon" SET "usageCount" = "usageCount" + 1
      WHERE "id" = ${couponId}
        AND ("usageLimit" IS NULL OR "usageCount" < "usageLimit")`;
    if (updated !== 1) {
      throw new BadRequestException('Esse cupom já atingiu o limite de uso');
    }
  }
}
