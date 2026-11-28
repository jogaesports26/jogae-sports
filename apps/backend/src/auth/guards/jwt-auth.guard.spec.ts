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
    staffMember: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  const jwt = { verifyAsync: jest.fn() };
  const guard = new JwtAuthGuard(jwt as any, prisma as any);
  const request = () => ({ headers: { authorization: 'Bearer x' } }) as any;
  const staffToken = {
    sub: 'staff-1',
    role: 'STAFF',
    ownerId: 'owner-antigo',
    permission: 'MANAGE_RESERVATIONS',
    iat,
  };
  const activeStaff = {
    active: true,
    ownerId: 'owner-1',
    permission: 'VIEW_ONLY',
    passwordChangedAt: null,
  };

  it('usa a permissão e o dono que estão no banco, não os do token', async () => {
    jwt.verifyAsync.mockResolvedValue(staffToken);
    prisma.staffMember.findUnique.mockResolvedValue(activeStaff);
    const req = request();

    await guard.canActivate(contextFor(req));

    expect(req.user).toMatchObject({
      ownerId: 'owner-1',
      permission: 'VIEW_ONLY',
    });
  });

  it.each([
    ['desativado', { ...activeStaff, active: false }],
    ['apagado', null],
    [
      'com senha trocada depois do login',
      { ...activeStaff, passwordChangedAt: new Date((iat + 60) * 1000) },
    ],
  ])('recusa funcionário %s', async (_caso, row) => {
    jwt.verifyAsync.mockResolvedValue(staffToken);
    prisma.staffMember.findUnique.mockResolvedValue(row);

    await expect(guard.canActivate(contextFor(request()))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('derruba o dono com senha trocada depois do login', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'o', role: 'COURT_OWNER', iat });
    prisma.user.findUnique.mockResolvedValue({
      passwordChangedAt: new Date((iat + 60) * 1000),
    });

    await expect(guard.canActivate(contextFor(request()))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('aceita o login feito no mesmo segundo da troca de senha', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'o', role: 'COURT_OWNER', iat });
    prisma.user.findUnique.mockResolvedValue({
      passwordChangedAt: new Date(iat * 1000 + 500),
    });

    await expect(guard.canActivate(contextFor(request()))).resolves.toBe(true);
  });
});
