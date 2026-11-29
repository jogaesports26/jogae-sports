import type { Tenant } from '../tenant';

/** Cliente fictício dos testes unitários. */
export function tenantFixture(n = 1): Tenant {
  return {
    organizationId: `org-${n}`,
    establishmentId: `est-${n}`,
    role: 'OWNER',
    status: 'ACTIVE',
  };
}
