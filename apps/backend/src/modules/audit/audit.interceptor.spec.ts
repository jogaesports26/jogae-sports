/* eslint-disable @typescript-eslint/unbound-method */
// Os métodos são passados só como chave dos metadados, nunca chamados soltos.
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { Audit } from './audit.decorator';
import { AuditInterceptor } from './audit.interceptor';

class Fake {
  @Audit('staff.update', { values: ['permission'], fieldNames: true })
  audited() {}
  plain() {}
}

describe('AuditInterceptor', () => {
  const prisma = { auditLog: { create: jest.fn() } };
  const interceptor = new AuditInterceptor(new Reflector(), prisma as never);
  const context = (handler: () => void) =>
    ({
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            sub: 'u1',
            role: 'COURT_OWNER',
            tenant: { organizationId: 'org-1' },
          },
          params: { id: 'alvo' },
          body: { permission: 'ADMIN', password: 'segredo' },
        }),
      }),
    }) as unknown as ExecutionContext;
  const run = (handler: () => void, next: CallHandler) =>
    firstValueFrom(interceptor.intercept(context(handler), next));

  beforeEach(() => prisma.auditLog.create.mockReset());

  it('registra quem, o quê e só os valores escolhidos, nunca a senha', async () => {
    await run(Fake.prototype.audited, { handle: () => of({ ok: true }) });
    const { data } = prisma.auditLog.create.mock.calls[0][0];
    expect(data).toEqual({
      organizationId: 'org-1',
      actorType: 'USER',
      actorId: 'u1',
      action: 'staff.update',
      entityId: 'alvo',
      metadata: { permission: 'ADMIN', fields: ['password', 'permission'] },
    });
    expect(JSON.stringify(data)).not.toContain('segredo');
  });

  it('não registra rota sem marcação', async () => {
    await run(Fake.prototype.plain, { handle: () => of(1) });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('não registra ação que falhou', async () => {
    await expect(
      run(Fake.prototype.audited, {
        handle: () => throwError(() => new Error('negado')),
      }),
    ).rejects.toThrow('negado');
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('falha ao registrar não derruba a resposta', async () => {
    prisma.auditLog.create.mockRejectedValue(new Error('banco fora'));
    await expect(
      run(Fake.prototype.audited, { handle: () => of('feito') }),
    ).resolves.toBe('feito');
  });
});
