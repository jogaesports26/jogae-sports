/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  Api,
  Tenant,
  at,
  client,
  createTenant,
  createTestApp,
} from './helpers';

describe('gravações simultâneas', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let api: Api;
  let tenant: Tenant;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    // Servidor já escutando: com várias chamadas juntas, o supertest não abre e fecha um por vez.
    await app.listen(0);
    api = client(app);
    tenant = await createTenant(api, 'c');
  });

  afterAll(async () => {
    await app.close();
  });

  const book = (courtId: string, hour: number, extra: object = {}) =>
    api('post', `/courts/${courtId}/reservations`, tenant.token, {
      guestName: 'Simultâneo',
      guestPhone: '85977770000',
      startsAt: at(8, hour),
      endsAt: at(8, hour + 1),
      ...extra,
    });

  it('só uma de várias reservas do mesmo horário é aceita', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => book(tenant.courtId, 9)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
  });

  it('cupom com um uso não é gasto duas vezes, nem em quadras diferentes', async () => {
    const coupon = await api('post', '/coupons', tenant.token, {
      code: 'UNICO',
      discountType: 'FIXED',
      discountValue: 5,
      usageLimit: 1,
    }).expect(201);
    const results = await Promise.all([
      book(tenant.courtId, 11, { couponCode: 'UNICO' }),
      book(tenant.secondCourtId, 11, { couponCode: 'UNICO' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    const row = await prisma.coupon.findUniqueOrThrow({
      where: { id: coupon.body.id },
    });
    expect(row.usageCount).toBe(1);
  });

  it('reserva e bloqueio disputando o horário: só um vence', async () => {
    const results = await Promise.all([
      book(tenant.courtId, 14),
      api(
        'post',
        `/courts/${tenant.courtId}/maintenance-blocks`,
        tenant.token,
        {
          startsAt: at(8, 14),
          endsAt: at(8, 15),
        },
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('o mesmo código de login só entra uma vez', async () => {
    const phone = '85980001000';
    const otp = await api('post', '/player-auth/request-otp', undefined, {
      phone,
    }).expect(200);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        api('post', '/player-auth/verify-otp', undefined, {
          phone,
          code: otp.body.devCode,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const stored = await prisma.otpCode.findFirstOrThrow({ where: { phone } });
    expect(stored.code).not.toBe(otp.body.devCode);
  });

  it('tentativas erradas simultâneas não passam do limite', async () => {
    const phone = '85980002000';
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        api('post', '/player-auth/verify-otp', undefined, {
          phone,
          code: '000000',
        }),
      ),
    );
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
    expect(results.filter((r) => r.status === 429)).toHaveLength(15);
  });

  it('o mesmo link de senha só troca a senha uma vez', async () => {
    process.env.PASSWORD_RESET_EXPOSE_DEV_TOKEN = 'true';
    const forgot = await api('post', '/auth/forgot-password', undefined, {
      email: tenant.email,
    });
    delete process.env.PASSWORD_RESET_EXPOSE_DEV_TOKEN;
    const passwords = ['Senha-Nova-1111', 'Senha-Nova-2222'];
    const results = await Promise.all(
      passwords.map((newPassword) =>
        api('post', '/auth/reset-password', undefined, {
          token: forgot.body.devResetToken,
          newPassword,
        }),
      ),
    );
    const winners = results.filter((r) => r.status < 300);
    expect(winners).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(1);
    // A senha que vale é a da chamada que venceu.
    const password = passwords[results.indexOf(winners[0])];
    await api('post', '/auth/login', undefined, {
      email: tenant.email,
      password,
    }).expect((r) => {
      if (r.status >= 300) throw new Error(`login recusado: ${r.status}`);
    });
  });
});
