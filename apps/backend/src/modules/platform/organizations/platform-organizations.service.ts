import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OrganizationStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service';
import { asTenant } from '../../../shared/database/tenant-scope';
import { round2 } from '../../../shared/money';
import type { PlatformSession } from '../auth/platform-auth.service';
import { periodOf } from '../metrics/domain/period';
import { situationOf } from '../metrics/domain/situation';
import { PlatformMetricsRepository } from '../metrics/platform-metrics.repository';

const HISTORY_SIZE = 50;
const ROLES = ['OWNER', 'ADMIN', 'ATTENDANT', 'VIEWER'] as const;

/** Ficha de um cliente e a única coisa que a plataforma muda nele: suspender e reativar. */
@Injectable()
export class PlatformOrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: PlatformMetricsRepository,
  ) {}

  async detail(id: string, days: number) {
    const period = periodOf(days);
    const [structure, rows] = await Promise.all([
      this.metrics.structure(id),
      this.metrics.organizations(period),
    ]);
    const row = rows.find((organization) => organization.id === id);
    if (!structure || !row) throw this.notFound();

    const suspension =
      row.status === 'SUSPENDED'
        ? (await this.metrics.history(id, HISTORY_SIZE)).find(
            (entry) => entry.action === 'organization.suspend',
          )
        : undefined;

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      situation: situationOf(row),
      isDemo: row.isDemo,
      since: row.since,
      owner: { name: row.ownerName, email: row.ownerEmail },
      suspension: suspension
        ? { reason: suspension.reason, at: suspension.at }
        : null,
      usage: {
        days,
        reservations: row.reservations,
        previousReservations: row.previousReservations,
        bookedValue: round2(row.revenue),
        previousBookedValue: round2(row.previousRevenue),
        lastReservationAt: row.lastReservationAt,
      },
      units: structure.units,
      team: Object.fromEntries(
        ROLES.map((role) => [role, structure.team[role] ?? 0]),
      ),
    };
  }

  async history(id: string) {
    if (!(await this.metrics.structure(id))) throw this.notFound();
    return this.metrics.history(id, HISTORY_SIZE);
  }

  /** Suspende ou reativa, com o motivo, no escopo só daquela organização. */
  async setStatus(
    admin: PlatformSession,
    id: string,
    status: OrganizationStatus,
    reason: string,
  ) {
    if (!(await this.metrics.structure(id))) throw this.notFound();
    const suspending = status === 'SUSPENDED';

    await asTenant(id, () =>
      this.prisma.$transaction(async (tx) => {
        // Só muda se ainda não estiver assim: o registro nunca repete.
        const { count } = await tx.organization.updateMany({
          where: { id, status: { not: status } },
          data: { status },
        });
        if (count !== 1) {
          throw new ConflictException(
            suspending
              ? 'Esse cliente já está suspenso'
              : 'Esse cliente não está suspenso',
          );
        }
        // Mudança e registro juntos: ou os dois, ou nenhum.
        await tx.auditLog.create({
          data: {
            organizationId: id,
            actorType: 'PLATFORM',
            actorId: admin.id,
            action: suspending
              ? 'organization.suspend'
              : 'organization.activate',
            entityId: id,
            metadata: { reason },
          },
        });
      }),
    );
    return { id, status };
  }

  private notFound() {
    return new NotFoundException('Cliente não encontrado');
  }
}
