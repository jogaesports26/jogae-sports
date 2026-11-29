import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { maintenanceOverlapping, reservationsOverlapping } from './occupancy';

const PRICE_RULE_ORDER = [
  { dayOfWeek: 'asc' as const },
  { startMinute: 'asc' as const },
];

/** Leituras de reservas e agenda. Não grava nada. */
@Injectable()
export class AgendaRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Semana da quadra para a página pública: sem dados de quem reservou. */
  publicWeek(courtId: string, start: Date, end: Date) {
    return Promise.all([
      this.prisma.reservation.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          status: { not: 'CANCELLED' },
        },
        select: { id: true, startsAt: true, endsAt: true, status: true },
      }),
      this.prisma.maintenanceBlock.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          completedAt: null,
        },
        // Resposta pública: custo e motivo da manutenção são do estabelecimento.
        select: { id: true, courtId: true, startsAt: true, endsAt: true },
      }),
      this.prisma.priceRule.findMany({
        where: { courtId },
        orderBy: PRICE_RULE_ORDER,
      }),
      this.prisma.recurringMaintenanceBlock.findMany({
        where: { courtId },
        select: {
          id: true,
          courtId: true,
          dayOfWeek: true,
          startMinute: true,
          endMinute: true,
        },
        orderBy: PRICE_RULE_ORDER,
      }),
    ]);
  }

  /** Semana da quadra para o painel, com instrutor e equipamentos. */
  ownerWeek(courtId: string, start: Date, end: Date) {
    return Promise.all([
      this.prisma.reservation.findMany({
        where: { courtId, startsAt: { gte: start, lt: end } },
        include: {
          instructor: { select: { id: true, name: true } },
          equipmentItems: true,
        },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.maintenanceBlock.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          completedAt: null,
        },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.priceRule.findMany({
        where: { courtId },
        orderBy: PRICE_RULE_ORDER,
      }),
      this.prisma.recurringMaintenanceBlock.findMany({
        where: { courtId },
        orderBy: PRICE_RULE_ORDER,
      }),
    ]);
  }

  /** Reservas ativas da unidade que começam no período. */
  activeOfEstablishment(establishmentId: string, start: Date, end: Date) {
    return this.prisma.reservation.findMany({
      where: {
        court: { establishmentId },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      include: {
        court: { select: { id: true, name: true } },
        instructor: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  findByIdPrefix(establishmentId: string, prefix: string) {
    return this.prisma.reservation.findFirst({
      where: {
        id: { startsWith: prefix },
        court: { establishmentId },
      },
      select: {
        id: true,
        courtId: true,
        startsAt: true,
        endsAt: true,
        status: true,
        guestName: true,
        customer: { select: { name: true } },
        court: { select: { name: true } },
      },
    });
  }

  /** Quadras da unidade com as faixas de funcionamento. */
  courtsWithOpeningHours(establishmentId: string) {
    return this.prisma.court.findMany({
      where: { establishmentId },
      select: {
        id: true,
        priceRules: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true },
        },
      },
    });
  }

  /** Períodos reservados das quadras informadas, numa consulta só. */
  reservedPeriods(courtIds: string[], start: Date, end: Date) {
    return this.prisma.reservation.findMany({
      where: {
        courtId: { in: courtIds },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      select: { courtId: true, startsAt: true, endsAt: true },
    });
  }

  ofPlayer(playerId: string) {
    return this.prisma.reservation.findMany({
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
  }

  /** Quadras ativas do estabelecimento com preços e tudo que ocupa o dia informado. */
  activeCourtsOfDay(slug: string, dayStart: Date, dayEnd: Date) {
    const dayOfWeek = dayStart.getDay();
    return this.prisma.court.findMany({
      where: { active: true, establishment: { slug } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        sport: true,
        minBookingMinutes: true,
        priceRules: {
          where: { dayOfWeek },
          select: { startMinute: true, endMinute: true, pricePerHour: true },
          orderBy: { startMinute: 'asc' },
        },
        recurringMaintenanceBlocks: {
          where: { dayOfWeek },
          select: { startMinute: true, endMinute: true },
        },
        reservations: {
          where: reservationsOverlapping(dayStart, dayEnd),
          select: { startsAt: true, endsAt: true },
        },
        maintenanceBlocks: {
          where: maintenanceOverlapping(dayStart, dayEnd),
          select: { startsAt: true, endsAt: true },
        },
      },
    });
  }
}
