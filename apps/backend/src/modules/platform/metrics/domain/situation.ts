export const SITUATIONS = [
  'ACTIVE',
  'STALLED',
  'INCOMPLETE',
  'SUSPENDED',
] as const;
export type Situation = (typeof SITUATIONS)[number];

/** Em que pé está o cliente. A ordem das regras importa: suspensão vem antes de tudo. */
export function situationOf(organization: {
  status: string;
  courts: number;
  pricedCourts: number;
  totalReservations: number;
  recentReservations: number;
}): Situation {
  if (organization.status === 'SUSPENDED') return 'SUSPENDED';
  if (
    organization.courts === 0 ||
    organization.pricedCourts === 0 ||
    organization.totalReservations === 0
  ) {
    return 'INCOMPLETE';
  }
  return organization.recentReservations === 0 ? 'STALLED' : 'ACTIVE';
}
