import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { asPlatform } from '../../../shared/database/tenant-scope';
import type { periodOf } from './domain/period';

export interface OrganizationRow {
  id: string;
  name: string;
  slug: string | null;
  status: string;
  isDemo: boolean;
  since: Date;
  units: number;
  courts: number;
  newCourts: number;
  pricedCourts: number;
  reservations: number;
  previousReservations: number;
  revenue: number;
  previousRevenue: number;
  totalReservations: number;
  recentReservations: number;
  lastReservationAt: Date | null;
  ownerName: string | null;
  ownerEmail: string | null;
}

export interface OrganizationStructure {
  units: {
    name: string | null;
    slug: string | null;
    courts: { name: string; sport: string; active: boolean; priced: boolean }[];
  }[];
  team: Record<string, number>;
}

export interface HistoryEntry {
  action: string;
  at: Date;
  /** Papel de quem fez, ou PLATFORM e SYSTEM (comando no servidor). */
  actor: string;
  /** Só em suspensão e reativação. */
  reason: string | null;
}

/** Só chama as funções do banco: a plataforma não consulta tabela de arena. */
@Injectable()
export class PlatformMetricsRepository {
  constructor(private readonly prisma: PrismaService) {}

  organizations(period: ReturnType<typeof periodOf>) {
    const { previous, from, to, recent, now } = period;
    return asPlatform(
      () => this.prisma.$queryRaw<OrganizationRow[]>`
        SELECT * FROM platform_organizations(
          ${previous}::timestamptz, ${from}::timestamptz, ${to}::timestamptz,
          ${recent}::timestamptz, ${now}::timestamptz)`,
    );
  }

  async players(from: Date, to: Date, includeDemo: boolean) {
    const [row] = await asPlatform(
      () => this.prisma.$queryRaw<{ players: number; newPlayers: number }[]>`
        SELECT * FROM platform_players(${from}::timestamptz, ${to}::timestamptz, ${includeDemo})`,
    );
    return row ?? { players: 0, newPlayers: 0 };
  }

  weekly(from: Date, to: Date, includeDemo: boolean) {
    return asPlatform(
      () => this.prisma.$queryRaw<{ week: string; reservations: number }[]>`
        SELECT * FROM platform_weekly(${from}::timestamptz, ${to}::timestamptz, ${includeDemo})`,
    );
  }

  /** `null` quando a organização não existe. */
  async structure(id: string): Promise<OrganizationStructure | null> {
    const [row] = await asPlatform(
      () => this.prisma.$queryRaw<{ data: OrganizationStructure | null }[]>`
        SELECT platform_organization(${id}) AS "data"`,
    );
    return row?.data ?? null;
  }

  history(id: string, limit: number) {
    return asPlatform(
      () => this.prisma.$queryRaw<HistoryEntry[]>`
        SELECT * FROM platform_history(${id}, ${limit}::int)`,
    );
  }
}
