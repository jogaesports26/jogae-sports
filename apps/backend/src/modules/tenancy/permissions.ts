import type { MembershipRole } from '@prisma/client';

export type Permission =
  | 'agenda:read'
  | 'booking:write'
  | 'establishment:manage'
  | 'customers:manage'
  | 'reports:read'
  | 'team:manage';

const MANAGEMENT: Permission[] = [
  'agenda:read',
  'booking:write',
  'establishment:manage',
  'customers:manage',
  'reports:read',
  'team:manage',
];

/** O que cada papel pode fazer. Rota sem permissão declarada é negada. */
export const ROLE_PERMISSIONS: Record<MembershipRole, readonly Permission[]> = {
  OWNER: MANAGEMENT,
  // Plano, cobrança e transferência de posse (ainda sem rotas) serão só do proprietário.
  ADMIN: MANAGEMENT,
  ATTENDANT: ['agenda:read', 'booking:write'],
  VIEWER: ['agenda:read'],
};
