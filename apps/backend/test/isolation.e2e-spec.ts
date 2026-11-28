/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  Api,
  Tenant,
  at,
  client,
  createPlayer,
  createTenant,
  createTestApp,
  day,
} from './helpers';

/**
 * Isolamento entre clientes: A (dono ou funcionário) tenta ler e alterar tudo que é de B.
 * Rota nova de gestão precisa entrar aqui.
 */
describe('isolamento entre clientes', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let api: Api;
  let a: Tenant;
  let b: Tenant;
  let playerB: Awaited<ReturnType<typeof createPlayer>>;
  let playerA: Awaited<ReturnType<typeof createPlayer>>;
  let playerReservationB: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = client(app);
    a = await createTenant(api, 'a');
    b = await createTenant(api, 'b');
    playerA = await createPlayer(api, '85944440000');
    playerB = await createPlayer(api, '85955550000');
    const created = await api(
      'post',
      `/public/courts/${b.courtId}/reservations`,
      playerB.token,
      { startsAt: at(4, 10), endsAt: at(4, 11) },
    ).expect(201);
    playerReservationB = created.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  /** Retrato dos dados de B: nada pode mudar durante os ataques. */
  async function snapshotOfB() {
    const ownerId = (
      await prisma.user.findUniqueOrThrow({ where: { email: b.email } })
    ).id;
    return prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
      include: {
        courts: {
          orderBy: { id: 'asc' },
          include: {
            priceRules: { orderBy: { id: 'asc' } },
            recurringMaintenanceBlocks: true,
            reservations: { orderBy: { id: 'asc' } },
            maintenanceBlocks: true,
            waitlist: true,
            reviews: true,
          },
        },
        instructors: true,
        coupons: true,
        equipment: { include: { courts: { select: { id: true } } } },
        staffMembers: true,
      },
    });
  }

  type Attack = [
    string,
    'get' | 'post' | 'patch' | 'put' | 'delete',
    () => string,
    (() => object)?,
  ];

  const slot = { startsAt: at(5, 12), endsAt: at(5, 13) };
  const guest = {
    guestName: 'Invasor',
    guestPhone: '85900000000',
    ...slot,
  };

  const foreignCourt: Attack[] = [
    ['ler quadra', 'get', () => `/courts/${b.courtId}`],
    [
      'editar quadra',
      'patch',
      () => `/courts/${b.courtId}`,
      () => ({ name: 'x1' }),
    ],
    ['desativar quadra', 'delete', () => `/courts/${b.courtId}`],
    [
      'trocar preços',
      'put',
      () => `/courts/${b.courtId}/price-rules`,
      () => ({ rules: [] }),
    ],
    [
      'trocar bloqueios fixos',
      'put',
      () => `/courts/${b.courtId}/recurring-maintenance-blocks`,
      () => ({ blocks: [] }),
    ],
    [
      'ler agenda',
      'get',
      () => `/courts/${b.courtId}/agenda?weekStart=${day(at(0, 12))}`,
    ],
    [
      'criar reserva',
      'post',
      () => `/courts/${b.courtId}/reservations`,
      () => guest,
    ],
    [
      'mudar status',
      'patch',
      () => `/courts/${b.courtId}/reservations/${b.reservationId}/status`,
      () => ({ status: 'NO_SHOW' }),
    ],
    [
      'remarcar',
      'patch',
      () => `/courts/${b.courtId}/reservations/${b.reservationId}/reschedule`,
      () => slot,
    ],
    [
      'cancelar',
      'delete',
      () => `/courts/${b.courtId}/reservations/${b.reservationId}`,
    ],
    ['ler manutenções', 'get', () => `/courts/${b.courtId}/maintenance-blocks`],
    [
      'criar bloqueio',
      'post',
      () => `/courts/${b.courtId}/maintenance-blocks`,
      () => slot,
    ],
    [
      'editar bloqueio',
      'patch',
      () => `/courts/${b.courtId}/maintenance-blocks/${b.blockId}`,
      () => ({ cost: 1 }),
    ],
    [
      'apagar bloqueio',
      'delete',
      () => `/courts/${b.courtId}/maintenance-blocks/${b.blockId}`,
    ],
    ['ler fila', 'get', () => `/courts/${b.courtId}/waitlist`],
    [
      'apagar da fila',
      'delete',
      () => `/courts/${b.courtId}/waitlist/${b.waitlistId}`,
    ],
  ];

  // Quadra própria na URL com o id de um registro alheio.
  const foreignChild: Attack[] = [
    [
      'status de reserva alheia',
      'patch',
      () => `/courts/${a.courtId}/reservations/${b.reservationId}/status`,
      () => ({ status: 'NO_SHOW' }),
    ],
    [
      'remarcar reserva alheia',
      'patch',
      () => `/courts/${a.courtId}/reservations/${b.reservationId}/reschedule`,
      () => slot,
    ],
    [
      'cancelar reserva alheia',
      'delete',
      () => `/courts/${a.courtId}/reservations/${b.reservationId}`,
    ],
    [
      'editar bloqueio alheio',
      'patch',
      () => `/courts/${a.courtId}/maintenance-blocks/${b.blockId}`,
      () => ({ cost: 1 }),
    ],
    [
      'apagar bloqueio alheio',
      'delete',
      () => `/courts/${a.courtId}/maintenance-blocks/${b.blockId}`,
    ],
    [
      'apagar fila alheia',
      'delete',
      () => `/courts/${a.courtId}/waitlist/${b.waitlistId}`,
    ],
  ];

  describe.each([
    ['dono', () => a.token],
    ['funcionário', () => a.staffToken],
  ])('%s de A', (_who, token) => {
    it.each([...foreignCourt, ...foreignChild])(
      'não consegue %s de B',
      async (...[, method, path, body]: Attack) => {
        const before = await snapshotOfB();
        const response = await api(method, path(), token(), body?.());
        // 403 vale para rotas que funcionário não tem; recurso alheio responde 404.
        expect([403, 404]).toContain(response.status);
        expect(await snapshotOfB()).toEqual(before);
      },
    );
  });

  const ownerOnly: Attack[] = [
    [
      'editar cupom',
      'patch',
      () => `/coupons/${b.couponId}`,
      () => ({ active: false }),
    ],
    ['apagar cupom', 'delete', () => `/coupons/${b.couponId}`],
    [
      'editar equipamento',
      'patch',
      () => `/equipment/${b.equipmentId}`,
      () => ({ name: 'xx' }),
    ],
    ['desativar equipamento', 'delete', () => `/equipment/${b.equipmentId}`],
    [
      'editar instrutor',
      'patch',
      () => `/instructors/${b.instructorId}`,
      () => ({ name: 'xx' }),
    ],
    ['desativar instrutor', 'delete', () => `/instructors/${b.instructorId}`],
    [
      'editar funcionário',
      'patch',
      () => `/staff/${b.staffId}`,
      () => ({ active: false }),
    ],
    ['desativar funcionário', 'delete', () => `/staff/${b.staffId}`],
    ['ver cliente', 'get', () => `/customers/${b.guestPhone}`],
    [
      'alterar cliente',
      'patch',
      () => `/customers/${playerB.id}/birth-date`,
      () => ({ birthDate: '1990-01-01' }),
    ],
    [
      'ver relatório',
      'get',
      () =>
        `/reservations/reports?from=${day(at(0, 12))}&to=${day(at(9, 12))}&courtId=${b.courtId}`,
    ],
    [
      'exportar relatório',
      'get',
      () =>
        `/reservations/reports/export?from=${day(at(0, 12))}&to=${day(at(9, 12))}&courtId=${b.courtId}`,
    ],
    [
      'buscar comprovante',
      'get',
      () => `/reservations/by-code/${b.reservationId.slice(0, 8)}`,
    ],
  ];

  it.each(ownerOnly)(
    'o dono de A não consegue %s de B',
    async (...[, method, path, body]: Attack) => {
      const before = await snapshotOfB();
      await api(method, path(), a.token, body?.()).expect(404);
      expect(await snapshotOfB()).toEqual(before);
    },
  );

  it.each([
    '/courts',
    '/coupons',
    '/equipment',
    '/instructors',
    '/staff',
    '/reviews',
    '/customers',
    '/customers/summary',
    '/customers/export',
    '/reservations/today',
    '/reservations/courts-week-summary',
    '/auth/me',
  ])('a listagem %s de A não traz nada de B', async (path) => {
    const response = await api('get', path, a.token).expect(200);
    const text = response.text;
    for (const secret of [
      b.courtId,
      b.couponId,
      b.equipmentId,
      b.instructorId,
      b.staffId,
      b.reservationId,
      b.guestPhone,
      playerB.phone,
      b.slug,
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('os relatórios gerais de A somam só as reservas de A', async () => {
    const range = `from=${day(at(0, 12))}&to=${day(at(9, 12))}`;
    const report = await api(
      'get',
      `/reservations/reports?${range}`,
      a.token,
    ).expect(200);
    expect(report.body.reservationsCount).toBe(1);
    expect(report.body.totalRevenue).toBe(100);
  });

  describe('referências cruzadas ao criar', () => {
    const base = () => ({ ...guest, startsAt: at(6, 12), endsAt: at(6, 13) });

    it.each([
      ['instrutor', () => ({ instructorId: b.instructorId }), 404],
      ['cupom', () => ({ couponCode: b.couponCode }), 400],
      [
        'equipamento',
        () => ({
          equipmentItems: [{ equipmentId: b.equipmentId, quantity: 1 }],
        }),
        400,
      ],
    ])('A não usa %s de B numa reserva', async (_what, extra, status) => {
      await api('post', `/courts/${a.courtId}/reservations`, a.token, {
        ...base(),
        ...extra(),
      }).expect(status);
    });

    it('A não vincula equipamento a quadra de B', async () => {
      await api('post', '/equipment', a.token, {
        name: 'Rede',
        pricePerUnit: 1,
        courtIds: [b.courtId],
      }).expect(400);
      await api('patch', `/equipment/${a.equipmentId}`, a.token, {
        courtIds: [b.courtId],
      }).expect(400);
    });

    it('cupom e equipamento de B não valem na lojinha de A', async () => {
      await api(
        'post',
        `/public/courts/${a.courtId}/coupons/validate`,
        undefined,
        {
          code: b.couponCode,
        },
      ).expect(400);
      await api(
        'post',
        `/public/courts/${a.courtId}/reservations`,
        playerA.token,
        {
          startsAt: at(6, 14),
          endsAt: at(6, 15),
          equipmentItems: [{ equipmentId: b.equipmentId, quantity: 1 }],
        },
      ).expect(400);
    });

    it('campos de posse enviados pelo navegador são ignorados', async () => {
      const bOwner = await prisma.user.findUniqueOrThrow({
        where: { email: b.email },
      });
      const created = await api('post', '/courts', a.token, {
        name: 'Tentativa',
        sport: 'FUTSAL',
        surfaceType: 'SINTETICO',
        ownerId: bOwner.id,
      }).expect(201);
      expect(created.body.ownerId).not.toBe(bOwner.id);
    });
  });

  describe('lojinha pública', () => {
    it('mostra só as quadras do próprio slug', async () => {
      const store = await api(
        'get',
        `/public/estabelecimentos/${a.slug}`,
      ).expect(200);
      expect(store.text).toContain(a.courtId);
      expect(store.text).not.toContain(b.courtId);
    });

    it('a agenda pública não expõe motivo, custo nem dados de clientes', async () => {
      const agenda = await api(
        'get',
        `/public/courts/${a.courtId}/agenda?weekStart=${day(at(0, 12))}`,
      ).expect(200);
      expect(agenda.body.maintenanceBlocks).toHaveLength(1);
      expect(agenda.text).not.toMatch(
        /Motivo interno|"cost"|guestPhone|playerId/,
      );
    });
  });

  describe('jogador', () => {
    it('não cancela, remarca nem avalia reserva de outro', async () => {
      const base = `/me/reservations/${playerReservationB}`;
      await api('delete', base, playerA.token).expect(404);
      await api('patch', `${base}/reschedule`, playerA.token, slot).expect(404);
      await api('post', `${base}/review`, playerA.token, { rating: 1 }).expect(
        404,
      );
    });

    it('não entra nas rotas de gestão', async () => {
      await api('get', '/courts', playerA.token).expect(403);
      await api('get', '/customers', playerA.token).expect(403);
    });
  });

  describe('perfis dentro do mesmo cliente', () => {
    it('funcionário não abre clientes, equipe, relatórios nem perfil', async () => {
      for (const path of ['/customers', '/staff', '/coupons', '/auth/me']) {
        await api('get', path, a.staffToken).expect(403);
      }
    });

    it('rebaixar e desativar valem na hora, com o mesmo token', async () => {
      const write = () =>
        api('post', `/courts/${b.courtId}/maintenance-blocks`, b.staffToken, {
          startsAt: at(7, 9),
          endsAt: at(7, 10),
        });
      await api('patch', `/staff/${b.staffId}`, b.token, {
        permission: 'VIEW_ONLY',
      }).expect(200);
      await write().expect(403);
      await api('get', '/courts', b.staffToken).expect(200);
      await api('delete', `/staff/${b.staffId}`, b.token).expect(200);
      await api('get', '/courts', b.staffToken).expect(401);
    });

    it('a recuperação de senha não devolve o token', async () => {
      const response = await api('post', '/auth/forgot-password', undefined, {
        email: a.email,
      }).expect(200);
      expect(response.body).not.toHaveProperty('devResetToken');
    });
  });

  // Falha conhecida (M5 em docs/multi-cliente): sai na etapa 5, com a ficha de cliente por organização.
  it.todo('a data de nascimento informada por uma arena não aparece na outra');
});
