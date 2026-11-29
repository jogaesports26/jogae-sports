import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourtsService } from '../../courts/courts.service';
import { calculateAvailableMinutes } from '../../courts/domain/available-minutes';
import { PublicCourtService } from '../../courts/public-court.service';
import type { Tenant } from '../../tenancy/tenant';
import { AgendaRepository } from '../data/agenda.repository';

/** Os sete dias a partir de `weekStart` (AAAA-MM-DD), no fuso do servidor. */
function weekFrom(weekStart: string) {
  const start = new Date(`${weekStart}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

/** Leituras da agenda: pública, do painel, de hoje, por código e resumo da semana. */
@Injectable()
export class AgendaService {
  constructor(
    private readonly agenda: AgendaRepository,
    private readonly courtsService: CourtsService,
    private readonly publicCourts: PublicCourtService,
  ) {}

  async getPublicAgenda(courtId: string, weekStart: string) {
    await this.publicCourts.getPublicCourt(courtId);

    const { start, end } = weekFrom(weekStart);
    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await this.agenda.publicWeek(courtId, start, end);

    return {
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    };
  }

  async getAgenda(courtId: string, tenant: Tenant, weekStart: string) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    const { start, end } = weekFrom(weekStart);
    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await this.agenda.ownerWeek(courtId, start, end);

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

    return this.agenda.activeOfEstablishment(
      tenant.establishmentId,
      start,
      end,
    );
  }

  /** Localiza a reserva pelo código curto do comprovante (8 primeiros caracteres do id), só entre as quadras da unidade. */
  async findByCode(tenant: Tenant, code: string) {
    if (!/^[0-9a-f]{8}$/i.test(code)) {
      throw new BadRequestException(
        'Código inválido: use os 8 caracteres do comprovante',
      );
    }
    const reservation = await this.agenda.findByIdPrefix(
      tenant.establishmentId,
      code.toLowerCase(),
    );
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
    const courts = await this.agenda.courtsWithOpeningHours(
      tenant.establishmentId,
    );
    if (courts.length === 0) return [];

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const reservations = await this.agenda.reservedPeriods(
      courts.map((court) => court.id),
      start,
      end,
    );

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
