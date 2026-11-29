/* eslint-disable @typescript-eslint/unbound-method */
// Os métodos são passados só como chave dos metadados, nunca chamados soltos.
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { MembershipRole } from '@prisma/client';
import { Can } from './can.decorator';
import { PermissionsGuard } from './permissions.guard';
import { tenantFixture } from './testing/tenant-fixture';

@Can('establishment:manage')
class Fake {
  inherited() {}
  @Can('booking:write')
  write() {}
}
class Bare {
  nothing() {}
}

const context = (
  type: new () => object,
  handler: () => void,
  role?: MembershipRole,
) =>
  ({
    getClass: () => type,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({
        user: role ? { tenant: { ...tenantFixture(), role } } : {},
      }),
    }),
  }) as unknown as ExecutionContext;

describe('PermissionsGuard', () => {
  const guard = new PermissionsGuard(new Reflector());
  const roles: MembershipRole[] = ['OWNER', 'ADMIN', 'ATTENDANT', 'VIEWER'];
  const allowed = (type: new () => object, handler: () => void) =>
    roles.filter((role) => {
      try {
        return guard.canActivate(context(type, handler, role));
      } catch {
        return false;
      }
    });

  it('usa a permissão da classe', () => {
    expect(allowed(Fake, Fake.prototype.inherited)).toEqual(['OWNER', 'ADMIN']);
  });

  it('a permissão da rota vale sobre a da classe', () => {
    expect(allowed(Fake, Fake.prototype.write)).toEqual([
      'OWNER',
      'ADMIN',
      'ATTENDANT',
    ]);
  });

  it('nega rota sem permissão declarada, mesmo para o proprietário', () => {
    expect(allowed(Bare, Bare.prototype.nothing)).toEqual([]);
  });

  it.each([
    ['GET', true],
    ['HEAD', true],
    ['POST', false],
    ['PATCH', false],
    ['PUT', false],
    ['DELETE', false],
  ])('conta suspensa: %s liberado = %s', (method, allowedMethod) => {
    const ctx = {
      getClass: () => Fake,
      getHandler: () => Fake.prototype.inherited,
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          user: { tenant: { ...tenantFixture(), status: 'SUSPENDED' } },
        }),
      }),
    } as unknown as ExecutionContext;
    if (allowedMethod) expect(guard.canActivate(ctx)).toBe(true);
    else expect(() => guard.canActivate(ctx)).toThrow('Conta suspensa');
  });

  it('nega quem não tem cliente (jogador)', () => {
    expect(() =>
      guard.canActivate(context(Fake, Fake.prototype.write)),
    ).toThrow(ForbiddenException);
  });
});
