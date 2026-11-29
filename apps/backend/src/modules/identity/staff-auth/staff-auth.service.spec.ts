import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { StaffAuthService } from './staff-auth.service';

describe('StaffAuthService', () => {
  const prisma = { user: { findUnique: jest.fn() } };
  const jwtService = { sign: jest.fn().mockReturnValue('fake.jwt.token') };
  const service = new StaffAuthService(prisma as any, jwtService as any);
  const password = bcrypt.hashSync('senhacerta', 10);
  const staff = (role = 'VIEWER', userRole = 'STAFF', links = 1) => ({
    id: 'staff-1',
    name: 'Fulano',
    email: 'fulano@teste.com',
    password,
    role: userRole,
    memberships: [{ role }].slice(0, links),
  });
  const login = (value = 'senhacerta') =>
    service.login({ email: 'fulano@teste.com', password: value });

  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['e-mail inexistente', null],
    ['funcionário sem vínculo ativo', staff('VIEWER', 'STAFF', 0)],
    ['conta de dono', staff('ATTENDANT', 'COURT_OWNER')],
  ])('rejeita %s', async (_caso, row) => {
    prisma.user.findUnique.mockResolvedValue(row);
    await expect(login()).rejects.toThrow(UnauthorizedException);
  });

  it('rejeita senha incorreta', async () => {
    prisma.user.findUnique.mockResolvedValue(staff());
    await expect(login('senhaerrada')).rejects.toThrow(UnauthorizedException);
  });

  it('só procura vínculos ativos da equipe (nunca o de proprietário)', async () => {
    prisma.user.findUnique.mockResolvedValue(staff());
    await login();
    expect(
      prisma.user.findUnique.mock.calls[0][0].include.memberships.where,
    ).toEqual({
      active: true,
      role: { in: ['ADMIN', 'ATTENDANT', 'VIEWER'] },
    });
  });

  it.each([
    ['VIEWER', 'VIEW_ONLY'],
    ['ATTENDANT', 'MANAGE_RESERVATIONS'],
    ['ADMIN', 'ADMIN'],
  ])(
    'devolve a permissão do papel %s no formato do painel',
    async (role, permission) => {
      prisma.user.findUnique.mockResolvedValue(staff(role));
      const result = await login();
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: 'staff-1',
        email: 'fulano@teste.com',
        role: 'STAFF',
        permission,
      });
      expect(result.user).toMatchObject({ role: 'STAFF', permission });
    },
  );
});
