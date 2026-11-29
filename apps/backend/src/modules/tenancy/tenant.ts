import type { MembershipRole, OrganizationStatus } from '@prisma/client';

/**
 * Em qual cliente a requisição está trabalhando. É resolvido no servidor, a partir do banco
 * (`JwtAuthGuard`); nada vindo do navegador ou do conteúdo do token entra aqui.
 */
export interface Tenant {
  organizationId: string;
  establishmentId: string;
  role: MembershipRole;
  status: OrganizationStatus;
}
