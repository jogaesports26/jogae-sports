import type { MembershipRole } from '@prisma/client';

/** Nomes que a tela de Equipe usa; por trás são papéis do vínculo. */
export enum StaffPermission {
  ADMIN = 'ADMIN',
  MANAGE_RESERVATIONS = 'MANAGE_RESERVATIONS',
  VIEW_ONLY = 'VIEW_ONLY',
}

/** Papéis que entram pelo acesso da equipe (o proprietário tem a própria porta). */
export const STAFF_ROLES: MembershipRole[] = ['ADMIN', 'ATTENDANT', 'VIEWER'];

const ROLE_BY_PERMISSION: Record<StaffPermission, MembershipRole> = {
  [StaffPermission.ADMIN]: 'ADMIN',
  [StaffPermission.MANAGE_RESERVATIONS]: 'ATTENDANT',
  [StaffPermission.VIEW_ONLY]: 'VIEWER',
};

export const roleFromPermission = (
  permission: StaffPermission,
): MembershipRole => ROLE_BY_PERMISSION[permission];

export function permissionFromRole(role: MembershipRole): StaffPermission {
  if (role === 'ADMIN') return StaffPermission.ADMIN;
  if (role === 'ATTENDANT') return StaffPermission.MANAGE_RESERVATIONS;
  // Papel desconhecido nesta porta fica com o menor acesso.
  return StaffPermission.VIEW_ONLY;
}
