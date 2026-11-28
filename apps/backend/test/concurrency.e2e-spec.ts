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
});
