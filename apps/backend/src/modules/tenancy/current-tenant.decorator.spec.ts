import { ForbiddenException } from '@nestjs/common';
import { requireTenant } from './current-tenant.decorator';

describe('requireTenant', () => {
  const tenant = {
    organizationId: 'org-1',
    establishmentId: 'est-1',
    role: 'OWNER' as const,
    status: 'ACTIVE' as const,
  };
  const user = { sub: 'u', role: 'COURT_OWNER' };

  it('devolve o cliente resolvido', () => {
    expect(requireTenant({ user: { ...user, tenant } })).toBe(tenant);
  });

  it.each([
    ['sem cliente', undefined],
    ['sem organização', { ...tenant, organizationId: '' }],
    ['sem unidade', { ...tenant, establishmentId: '' }],
  ])('nega %s', (_caso, value) => {
    expect(() => requireTenant({ user: { ...user, tenant: value } })).toThrow(
      ForbiddenException,
    );
  });
});
