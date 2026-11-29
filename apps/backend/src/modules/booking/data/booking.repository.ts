import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service';
import {
  assertSameDay,
  priceForPeriod,
  toMinutesSinceMidnight,
} from '../domain/price';

/** Consultas e gravações que a criação e a remarcação de reservas compartilham. */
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
        status: { not: 'CANCELLED' },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      },
    });

    if (overlappingReservation) {
      throw new ConflictException('Já existe uma reserva nesse horário');
    }

    const overlappingBlock = await db.maintenanceBlock.findFirst({
      where: {
        courtId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        completedAt: null,
      },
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
