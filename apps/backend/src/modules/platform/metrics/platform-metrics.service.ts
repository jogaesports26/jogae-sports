import { Injectable } from '@nestjs/common';
import { round2 } from '../../../shared/money';
import { chartWeeks, periodOf } from './domain/period';
import { SITUATIONS, situationOf } from './domain/situation';
import type {
  ListOrganizationsDto,
  PlatformPeriodDto,
} from './dto/platform-query.dto';
import { PlatformMetricsRepository } from './platform-metrics.repository';

export const PAGE_SIZE = 20;
const TOP_SIZE = 5;

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

@Injectable()
export class PlatformMetricsService {
  constructor(private readonly metrics: PlatformMetricsRepository) {}

  async overview(query: PlatformPeriodDto) {
    const period = periodOf(query.dias);
    const chart = chartWeeks(period.now);
    const [organizations, players, weekly] = await Promise.all([
      this.clients(period, query.includeDemo),
      this.metrics.players(period.from, period.to, query.includeDemo),
      this.metrics.weekly(chart.from, chart.to, query.includeDemo),
    ]);
    const total = (pick: (o: (typeof organizations)[number]) => number) =>
      organizations.reduce((sum, o) => sum + pick(o), 0);
    const count = (test: (o: (typeof organizations)[number]) => boolean) =>
      organizations.filter(test).length;
    const byWeek = new Map(weekly.map((w) => [w.week, w.reservations]));

    return {
      period: { days: query.dias, from: period.from, to: period.to },
      totals: {
        organizations: organizations.length,
        activeOrganizations: count((o) => o.reservations > 0),
        courts: total((o) => o.courts),
        newCourts: total((o) => o.newCourts),
        reservations: total((o) => o.reservations),
        previousReservations: total((o) => o.previousReservations),
        // Valor que as arenas movimentam; não é faturamento da plataforma.
        bookedValue: round2(total((o) => o.revenue)),
        previousBookedValue: round2(total((o) => o.previousRevenue)),
        players: players.players,
        newPlayers: players.newPlayers,
      },
      situations: this.countSituations(organizations),
      weekly: chart.weeks.map((week) => ({
        week,
        reservations: byWeek.get(week) ?? 0,
      })),
      funnel: {
        created: organizations.length,
        withCourt: count((o) => o.courts > 0),
        withPrice: count((o) => o.pricedCourts > 0),
        withReservation: count((o) => o.totalReservations > 0),
      },
      top: organizations
        .filter((o) => o.reservations > 0)
        .sort(
          (a, b) => b.reservations - a.reservations || b.revenue - a.revenue,
        )
        .slice(0, TOP_SIZE)
        .map((o) => ({
          id: o.id,
          name: o.name,
          reservations: o.reservations,
          bookedValue: round2(o.revenue),
        })),
    };
  }

  async organizations(query: ListOrganizationsDto) {
    const all = await this.clients(periodOf(query.dias), query.includeDemo);
    const search = fold(query.q?.trim() ?? '');
    const found = all.filter(
      (o) =>
        !search ||
        fold(
          `${o.name} ${o.slug ?? ''} ${o.ownerName ?? ''} ${o.ownerEmail ?? ''}`,
        ).includes(search),
    );
    const filtered = found
      .filter((o) => !query.situacao || o.situation === query.situacao)
      .sort(
        (a, b) =>
          b.reservations - a.reservations ||
          a.name.localeCompare(b.name, 'pt-BR'),
      );
    const totalPaginas = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const pagina = Math.min(query.pagina, totalPaginas);

    return {
      items: filtered
        .slice((pagina - 1) * PAGE_SIZE, pagina * PAGE_SIZE)
        .map((o) => ({
          id: o.id,
          name: o.name,
          slug: o.slug,
          situation: o.situation,
          isDemo: o.isDemo,
          since: o.since,
          units: o.units,
          courts: o.courts,
          reservations: o.reservations,
          bookedValue: round2(o.revenue),
          lastReservationAt: o.lastReservationAt,
          owner: { name: o.ownerName, email: o.ownerEmail },
        })),
      total: filtered.length,
      pagina,
      porPagina: PAGE_SIZE,
      totalPaginas,
      // Contagem de cada filtro, considerando a busca.
      situations: this.countSituations(found),
    };
  }

  private async clients(
    period: ReturnType<typeof periodOf>,
    includeDemo: boolean,
  ) {
    const rows = await this.metrics.organizations(period);
    return rows
      .filter((row) => includeDemo || !row.isDemo)
      .map((row) => ({ ...row, situation: situationOf(row) }));
  }

  private countSituations(organizations: { situation: string }[]) {
    return Object.fromEntries(
      SITUATIONS.map((situation) => [
        situation,
        organizations.filter((o) => o.situation === situation).length,
      ]),
    );
  }
}
