import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

function contextFor(request: Record<string, unknown>) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard (sessão conferida no banco)', () => {
  const iat = 1_800_000_000;
  const prisma = {
    user: { findUnique: jest.fn() },
  };
  const jwt = { verifyAsync: jest.fn() };
  const guard = new JwtAuthGuard(jwt as any, prisma as any);
  const request = () => ({ headers: { authorization: 'Bearer x' } }) as any;
  const staffToken = {
    sub: 'staff-1',
    role: 'STAFF',
    permission: 'MANAGE_RESERVATIONS',
    iat,
  };
  const link = (role: string) => ({
    role,
    organization: {
      id: 'org-1',
      status: 'ACTIVE',
      establishments: [{ id: 'est-1' }],
    },
  });
  const activeStaff = {
    role: 'STAFF',
    passwordChangedAt: null as Date | null,
    memberships: [link('VIEWER')],
  };
  const ownerRow = (passwordChangedAt: Date | null, links = 1) => ({
    role: 'COURT_OWNER',
    passwordChangedAt,
    memberships: [link('OWNER')].slice(0, links),
  });

  it('usa a permissão que está no banco, não a do token', async () => {
    jwt.verifyAsync.mockResolvedValue(staffToken);
    prisma.user.findUnique.mockResolvedValue(activeStaff);
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user).toMatchObject({ permission: 'VIEW_ONLY' });
  });

  it.each([
    ['desativado', { ...activeStaff, memberships: [] }],
    ['que virou conta de dono', { ...activeStaff, role: 'COURT_OWNER' }],
    ['apagado', null],
    [
      'com senha trocada depois do login',
      { ...activeStaff, passwordChangedAt: new Date((iat + 60) * 1000) },
    ],
  ])('recusa funcionário %s', async (_caso, row) => {
    jwt.verifyAsync.mockResolvedValue(staffToken);
    prisma.user.findUnique.mockResolvedValue(row);

    await expect(guard.canActivate(contextFor(request()))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('derruba o dono com senha trocada depois do login', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'o', role: 'COURT_OWNER', iat });
    prisma.user.findUnique.mockResolvedValue(
      ownerRow(new Date((iat + 60) * 1000)),
    );

    await expect(guard.canActivate(contextFor(request()))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('aceita o login feito no mesmo segundo da troca de senha', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'o', role: 'COURT_OWNER', iat });
    prisma.user.findUnique.mockResolvedValue(
      ownerRow(new Date(iat * 1000 + 500)),
    );

    await expect(guard.canActivate(contextFor(request()))).resolves.toBe(true);
  });

  it('monta o cliente do dono a partir do vínculo no banco', async () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 'o',
      role: 'COURT_OWNER',
      iat,
      tenant: { organizationId: 'org-forjada' },
    });
    prisma.user.findUnique.mockResolvedValue(ownerRow(null));
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user.tenant).toEqual({
      organizationId: 'org-1',
      establishmentId: 'est-1',
      role: 'OWNER',
      status: 'ACTIVE',
    });
  });

  it('sem vínculo ativo, o dono fica sem cliente', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'o', role: 'COURT_OWNER', iat });
    prisma.user.findUnique.mockResolvedValue(ownerRow(null, 0));
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user.tenant).toBeUndefined();
  });

  it('funcionário só leitura vira Leitura na unidade do dono', async () => {
    jwt.verifyAsync.mockResolvedValue(staffToken);
    prisma.user.findUnique.mockResolvedValue(activeStaff);
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user.tenant).toEqual({
      organizationId: 'org-1',
      establishmentId: 'est-1',
      role: 'VIEWER',
      status: 'ACTIVE',
    });
  });

  it('ignora cliente enviado no token do jogador', async () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 'p',
      role: 'PLAYER',
      iat,
      tenant: { organizationId: 'org-1' },
    });
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user.tenant).toBeUndefined();
  });
});
