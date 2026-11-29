import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { CourtsService } from '../../courts/courts.service';
import { calculateAvailableMinutes } from '../../courts/domain/available-minutes';
import { PublicCourtService } from '../../courts/public-court.service';
import type { Tenant } from '../../tenancy/tenant';

/** Leituras da agenda: pública, do painel, de hoje, por código e resumo da semana. */
@Injectable()
export class AgendaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtsService: CourtsService,
    private readonly publicCourts: PublicCourtService,
  ) {}

  async getPublicAgenda(courtId: string, weekStart: string) {
    await this.publicCourts.getPublicCourt(courtId);

    const start = new Date(`${weekStart}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await Promise.all([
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
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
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
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
    ]);

    return {
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    };
  }

  async getAgenda(courtId: string, tenant: Tenant, weekStart: string) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    const start = new Date(`${weekStart}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await Promise.all([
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
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
      this.prisma.recurringMaintenanceBlock.findMany({
        where: { courtId },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
    ]);

    return {
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    };
  }

  async getTodayReservations(tenant: Tenant) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return this.prisma.reservation.findMany({
      where: {
        court: { establishmentId: tenant.establishmentId },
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

  /** Localiza a reserva pelo código curto do comprovante (8 primeiros caracteres do id), só entre as quadras da unidade. */
  async findByCode(tenant: Tenant, code: string) {
    if (!/^[0-9a-f]{8}$/i.test(code)) {
      throw new BadRequestException(
        'Código inválido: use os 8 caracteres do comprovante',
      );
    }
    const reservation = await this.prisma.reservation.findFirst({
      where: {
        id: { startsWith: code.toLowerCase() },
        court: { establishmentId: tenant.establishmentId },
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
    if (!reservation) throw new NotFoundException('Reserva não encontrada');
    return {
      id: reservation.id,
      courtId: reservation.courtId,
      courtName: reservation.court.name,
      startsAt: reservation.startsAt,
      endsAt: reservation.endsAt,
      status: reservation.status,
      customerName: reservation.customer?.name ?? reservation.guestName ?? null,
    };
  }

  /**
   * Para os cards de Quadras: reservas e ocupação dos próximos 7 dias de cada quadra da unidade.
   * Uma consulta de quadras e uma de reservas para todas, em vez de uma por quadra.
   */
  async getCourtsWeekSummary(tenant: Tenant) {
    const courts = await this.prisma.court.findMany({
      where: { establishmentId: tenant.establishmentId },
      select: {
        id: true,
        priceRules: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true },
        },
      },
    });
    if (courts.length === 0) return [];

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const reservations = await this.prisma.reservation.findMany({
      where: {
        courtId: { in: courts.map((court) => court.id) },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      select: { courtId: true, startsAt: true, endsAt: true },
    });

    return courts.map((court) => {
      const own = reservations.filter((r) => r.courtId === court.id);
      const reservedMinutes = own.reduce(
        (sum, r) => sum + (r.endsAt.getTime() - r.startsAt.getTime()) / 60000,
        0,
      );
      const availableMinutes = calculateAvailableMinutes([court], start, end);
      const occupancyRate =
        availableMinutes > 0
          ? Math.min(reservedMinutes / availableMinutes, 1)
          : 0;
      return {
        courtId: court.id,
        reservationsCount: own.length,
        occupancyRate: Math.round(occupancyRate * 1000) / 1000,
      };
    });
  }
}
