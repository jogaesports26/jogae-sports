/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/shared/database/prisma.service';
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
  let customerB: string;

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
    customerB = created.body.customerId;
  });

  afterAll(async () => {
    await app.close();
  });

  /** Retrato dos dados de B: nada pode mudar durante os ataques. */
  async function snapshotOfB() {
    const { organizationId } = await prisma.establishment.findUniqueOrThrow({
      where: { slug: b.slug },
    });
    return prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      include: {
        establishments: {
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
            equipment: { include: { courts: { select: { id: true } } } },
          },
        },
        coupons: true,
        customers: { orderBy: { id: 'asc' } },
        memberships: { orderBy: { id: 'asc' }, include: { user: true } },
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
      () => `/customers/${customerB}`,
      () => ({ notes: 'invadido' }),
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
      const other = await prisma.establishment.findUniqueOrThrow({
        where: { slug: b.slug },
      });
      const created = await api('post', '/courts', a.token, {
        name: 'Tentativa',
        sport: 'FUTSAL',
        surfaceType: 'SINTETICO',
        organizationId: other.organizationId,
        establishmentId: other.id,
      }).expect(201);
      expect(created.body.organizationId).not.toBe(other.organizationId);
      expect(created.body.establishmentId).not.toBe(other.id);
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

  describe('administrador', () => {
    let token: string;
    let id: string;

    beforeAll(async () => {
      const email = 'admin-a@isolamento.test';
      const created = await api('post', '/staff', a.token, {
        name: 'Admin A',
        email,
        password: a.password,
        permission: 'ADMIN',
      }).expect(201);
      id = created.body.id;
      const login = await api('post', '/staff-auth/login', undefined, {
        email,
        password: a.password,
      }).expect(201);
      expect(login.body.user.permission).toBe('ADMIN');
      token = login.body.accessToken;
    });

    it('gerencia a própria arena: perfil, clientes, equipe e relatórios', async () => {
      for (const path of [
        '/auth/me',
        '/courts',
        '/customers',
        '/coupons',
        '/staff',
        `/reservations/reports?from=${day(at(-7, 12))}&to=${day(at(7, 12))}`,
      ]) {
        await api('get', path, token).expect(200);
      }
      const profile = await api('patch', '/auth/me', token, {
        aboutDescription: 'Editado pela administração',
      }).expect(200);
      expect(profile.body.establishmentSlug).toBe(a.slug);
    });

    it('não alcança outro cliente', async () => {
      await api('get', `/courts/${b.courtId}`, token).expect(404);
      await api('patch', `/staff/${b.staffId}`, token, {
        active: false,
      }).expect(404);
      const list = await api('get', '/staff', token).expect(200);
      expect(list.text).not.toContain(b.staffId);
    });

    it('não muda o próprio acesso nem alcança o proprietário', async () => {
      await api('patch', `/staff/${id}`, token, {
        permission: 'VIEW_ONLY',
      }).expect(403);
      await api('delete', `/staff/${id}`, token).expect(403);
      const owner = await prisma.user.findUniqueOrThrow({
        where: { email: a.email },
      });
      await api('patch', `/staff/${owner.id}`, token, { active: false }).expect(
        404,
      );
      await api('patch', `/staff/${id}`, token, { name: 'Outro Nome' }).expect(
        200,
      );
    });

    it('perde o acesso de gestão assim que é rebaixado', async () => {
      await api('patch', `/staff/${id}`, a.token, {
        permission: 'VIEW_ONLY',
      }).expect(200);
      await api('get', '/customers', token).expect(403);
      await api('get', '/auth/me', token).expect(403);
      await api('get', '/courts', token).expect(200);
    });
  });

  describe('ficha do cliente por organização', () => {
    const phone = '85966660000';
    const birthOf = async (token: string) => {
      const list = await api('get', '/customers?q=85966660000', token).expect(
        200,
      );
      return list.body.items[0];
    };
    let shared: Awaited<ReturnType<typeof createPlayer>>;

    beforeAll(async () => {
      shared = await createPlayer(api, phone);
      await api('patch', '/player-auth/me', shared.token, {
        name: 'Jogador das Duas',
      }).expect(200);
      for (const [courtId, hour] of [
        [a.courtId, 15],
        [b.courtId, 15],
      ] as const) {
        await api(
          'post',
          `/public/courts/${courtId}/reservations`,
          shared.token,
          {
            startsAt: at(9, hour),
            endsAt: at(9, hour + 1),
          },
        ).expect(201);
      }
    });

    const edit = (token: string, id: string, data: object) =>
      api('patch', `/customers/${id}`, token, data);

    it('o que uma arena anota na ficha não aparece na outra', async () => {
      const inA = await birthOf(a.token);
      const inB = await birthOf(b.token);
      expect(inA.id).not.toBe(inB.id);
      await edit(a.token, inA.id, {
        birthDate: '1990-05-20',
        notes: 'Prefere o fim da tarde',
      }).expect(200);
      expect((await birthOf(a.token)).birthDate).toContain('1990-05-20');
      expect(await birthOf(b.token)).toMatchObject({
        birthDate: null,
        notes: null,
      });
      await edit(b.token, inB.id, { birthDate: '1985-01-02' }).expect(200);
      expect((await birthOf(a.token)).birthDate).toContain('1990-05-20');
      // Pelo id da ficha alheia: não existe para esta arena.
      await edit(b.token, inA.id, { notes: 'x' }).expect(404);
    });

    it('nome corrigido pela arena não é desfeito pela próxima reserva', async () => {
      const inB = await birthOf(b.token);
      await edit(b.token, inB.id, { name: 'Nome Corrigido' }).expect(200);
      await api('patch', '/player-auth/me', shared.token, {
        name: 'Outro Nome',
      }).expect(200);
      await api(
        'post',
        `/public/courts/${b.courtId}/reservations`,
        shared.token,
        {
          startsAt: at(12, 15),
          endsAt: at(12, 16),
        },
      ).expect(201);
      expect((await birthOf(b.token)).name).toBe('Nome Corrigido');
    });

    it('valida o que a ficha aceita', async () => {
      const { id } = await birthOf(a.token);
      for (const data of [
        { name: ' ' },
        { name: null },
        { birthDate: 'ontem' },
        { birthDate: '2999-01-01' },
        { notes: 'x'.repeat(1001) },
        { phone: '85900000000' },
      ]) {
        const response = await edit(a.token, id, data);
        // Campo desconhecido é descartado pela API; os demais são recusados.
        if ('phone' in data) expect(response.body.phone).toBe(phone);
        else expect(response.status).toBe(400);
      }
      await edit(a.token, id, { birthDate: null }).expect(200);
      expect((await birthOf(a.token)).birthDate).toBeNull();
    });

    it('reservas de balcão e do jogador com o mesmo telefone caem numa ficha só', async () => {
      await api('post', `/courts/${a.secondCourtId}/reservations`, a.token, {
        guestName: 'Mesmo Telefone',
        guestPhone: '(85) 96666-0000',
        startsAt: at(10, 15),
        endsAt: at(10, 16),
      }).expect(201);
      const customer = await birthOf(a.token);
      expect(customer).toMatchObject({
        phone,
        playerId: shared.id,
        name: 'Jogador das Duas',
        upcomingReservations: 2,
      });
      const history = await api('get', `/customers/${phone}`, a.token).expect(
        200,
      );
      expect(history.body).toHaveLength(2);
    });

    it('reservas simultâneas de um telefone novo criam uma única ficha', async () => {
      const results = await Promise.all(
        [a.courtId, a.secondCourtId].map((courtId) =>
          api('post', `/courts/${courtId}/reservations`, a.token, {
            guestName: 'Corrida',
            guestPhone: '85977771111',
            startsAt: at(11, 10),
            endsAt: at(11, 11),
          }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([201, 201]);
      expect(
        await prisma.customer.count({ where: { phone: '85977771111' } }),
      ).toBe(1);
    });
  });
});
