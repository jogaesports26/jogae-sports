import type { Prisma } from '@prisma/client';

/**
 * O que ocupa uma quadra num período. A conferência de conflito e a consulta de horários
 * livres usam estes mesmos filtros, para uma não discordar da outra.
 */
export const reservationsOverlapping = (startsAt: Date, endsAt: Date) =>
  ({
    status: { not: 'CANCELLED' },
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
  }) satisfies Prisma.ReservationWhereInput;

export const maintenanceOverlapping = (startsAt: Date, endsAt: Date) =>
  ({
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
    completedAt: null,
  }) satisfies Prisma.MaintenanceBlockWhereInput;
