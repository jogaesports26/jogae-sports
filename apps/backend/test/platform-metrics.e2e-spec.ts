/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
// Números da plataforma: conferidos com dados montados aqui, e sem dado de cliente final.
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient, ReservationStatus } from '@prisma/client';
import { runOrganizationCommand } from '../src/cli/organization';
import { runPlatformAdminCommand } from '../src/cli/platform-admin';
import { totpCode, totpStep } from '../src/modules/platform/auth/totp';
import { PrismaService } from '../src/shared/database/prisma.service';
import { acrossTenants, asPlatform } from '../src/shared/database/tenant-scope';
import {
  client,
  createTenant,
  createTestApp,
  type Api,
  type Tenant,
} from './helpers';

const SECRETS = [
  'Segredo Cliente Final',
  '85912345678',
  'Jogadora Secreta',
  '85987651234',
  'anotação sigilosa',
];

interface Booking {
  daysAgo: number;
  price?: number;
  status?: ReservationStatus;
  player?: string;
}

describe('números da plataforma', () => {
  let app: NestExpressApplication;
  let owner: PrismaClient;
  let db: PrismaService;
  let api: Api;
  let token: string;
  let arena: Tenant;
  const players = new Map<string, string>();

  const dayAt = (daysAgo: number, hour: number) => {
    const date = new Date();
    date.setDate(date.getDate() - daysAgo);
    date.setHours(hour, 0, 0, 0);
    return date;
  };

  const playerId = async (phone: string) => {
    if (!players.has(phone)) {
      const created = await owner.player.create({
        data: { phone, name: 'Jogadora Secreta' },
      });
      players.set(phone, created.id);
    }
    return players.get(phone)!;
  };

  async function organization(
    slug: string,
    options: {
      courts?: number;
      priced?: boolean;
      bookings?: Booking[];
      suspended?: boolean;
      demo?: boolean;
    } = {},
  ) {
    const user = await owner.user.create({
      data: {
        name: `Dono ${slug}`,
        email: `${slug}@numeros.test`,
        password: 'x',
        role: 'COURT_OWNER',
      },
    });
    const org = await owner.organization.create({
      data: {
        name: `Arena ${slug}`,
        status: options.suspended ? 'SUSPENDED' : 'ACTIVE',
        isDemo: options.demo ?? false,
        memberships: { create: { userId: user.id, role: 'OWNER' } },
      },
    });
    const unit = await owner.establishment.create({
      data: { organizationId: org.id, slug, name: `Arena ${slug}` },
    });
    const courts: string[] = [];
    for (let i = 0; i < (options.courts ?? 1); i++) {
      const court = await owner.court.create({
        data: {
          organizationId: org.id,
          establishmentId: unit.id,
          name: `Q${i}`,
          sport: 'FUTSAL',
          surfaceType: 'X',
          priceRules:
            options.priced === false
              ? undefined
              : {
                  create: {
                    dayOfWeek: 1,
                    startMinute: 480,
                    endMinute: 1320,
                    pricePerHour: 100,
                  },
                },
        },
      });
      courts.push(court.id);
    }
    for (const [index, booking] of (options.bookings ?? []).entries()) {
      const startsAt = dayAt(booking.daysAgo, 8 + (index % 12));
      const phone = booking.player;
      const customer = await owner.customer.create({
        data: {
          organizationId: org.id,
          phone: `8591234${org.id.slice(0, 4)}${index}`,
          name: 'Segredo Cliente Final',
          notes: 'anotação sigilosa',
        },
      });
      await owner.reservation.create({
        data: {
          organizationId: org.id,
          courtId: courts[0],
          customerId: customer.id,
          playerId: phone ? await playerId(phone) : null,
          guestName: 'Segredo Cliente Final',
          guestPhone: '85912345678',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 3600_000),
          priceSnapshot: booking.price ?? 100,
          status: booking.status ?? 'CONFIRMED',
        },
      });
    }
    return org.id;
  }

  const overview = (query = '') =>
    api('get', `/platform/overview${query}`, token);
  const list = (query = '') =>
    api('get', `/platform/organizations${query}`, token);
  const bySlug = async (query = '') =>
    Object.fromEntries(
      (await list(query).expect(200)).body.items.map((i: { slug: string }) => [
        i.slug,
        i,
      ]),
    ) as Record<string, any>;

  beforeAll(async () => {
    ({ app, prisma: owner } = await createTestApp());
    await app.listen(0);
    db = app.get(PrismaService);
    api = client(app);
    // O banco é compartilhado com os outros arquivos de teste: o que veio deles sai da conta.
    await owner.organization.updateMany({ data: { isDemo: true } });

    await organization('ativa', {
      courts: 2,
      bookings: [
        { daysAgo: 1, price: 80.5, player: '85987651234' },
        { daysAgo: 3, price: 100, player: '85900000010' },
        // Fora das contas: cancelada.
        { daysAgo: 2, price: 999, status: 'CANCELLED' },
        // Falta conta como reserva, como no Financeiro da arena.
        { daysAgo: 5, price: 50, status: 'NO_SHOW' },
        // Período anterior.
        { daysAgo: 40, price: 70, player: '85987651234' },
      ],
    });
    await organization('parada', {
      bookings: [{ daysAgo: 20, price: 60, player: '85900000011' }],
    });
    await organization('sem-preco', { priced: false });
    await organization('suspensa', {
      suspended: true,
      bookings: [{ daysAgo: 2, price: 40 }],
    });
    await organization('demo', {
      demo: true,
      bookings: [{ daysAgo: 1, price: 5000, player: '85900000012' }],
    });
    await organization('futura', {
      bookings: [{ daysAgo: -4, price: 90 }],
    });
    arena = await createTenant(api, 'numeros');
    // Criado pela API: fica de fora para os números serem só os montados acima.
    await owner.organization.updateMany({
      where: { establishments: { some: { slug: arena.slug } } },
      data: { isDemo: true },
    });

    const lines: string[] = [];
    await runPlatformAdminCommand(
      owner,
      ['create', 'numeros@plataforma.test', 'Dono'],
      (line) => lines.push(line),
    );
    const value = (label: string) =>
      lines.find((l) => l.startsWith(label))!.slice(label.length);
    const step1 = await api('post', '/platform/auth/login', undefined, {
      email: 'numeros@plataforma.test',
      password: value('Senha provisória: '),
    }).expect(200);
    const step2 = await api('post', '/platform/auth/verify', undefined, {
      challengeToken: step1.body.challengeToken,
      code: totpCode(value('Chave do autenticador: '), totpStep(Date.now())),
    }).expect(200);
    token = step2.body.accessToken;
  }, 60_000);

  afterAll(async () => {
    await owner.platformAdmin.deleteMany({
      where: { email: 'numeros@plataforma.test' },
    });
    await app.close();
  });

  it('só a sessão da plataforma vê os números', async () => {
    for (const path of ['/platform/overview', '/platform/organizations']) {
      await api('get', path).expect(401);
      await api('get', path, arena.token).expect(401);
      await api('get', path, arena.staffToken).expect(401);
    }
  });

  it('visão geral: totais do período e do anterior', async () => {
    const { body } = await overview().expect(200);
    expect(body.totals).toEqual({
      organizations: 5,
      // ativa, parada e suspensa tiveram reserva nos 30 dias; "futura" só marcada para depois.
      activeOrganizations: 3,
      courts: 6,
      newCourts: 6,
      reservations: 5,
      previousReservations: 1,
      bookedValue: 330.5,
      previousBookedValue: 70,
      players: 3,
      // A jogadora de 40 dias atrás não é nova.
      newPlayers: 2,
    });
    expect(body.situations).toEqual({
      ACTIVE: 2,
      STALLED: 1,
      INCOMPLETE: 1,
      SUSPENDED: 1,
    });
    expect(body.funnel).toEqual({
      created: 5,
      withCourt: 5,
      withPrice: 4,
      withReservation: 4,
    });
    expect(body.top.map((t: { name: string }) => t.name)).toEqual([
      'Arena ativa',
      'Arena parada',
      'Arena suspensa',
    ]);
    expect(body.top[0]).toMatchObject({ reservations: 3, bookedValue: 230.5 });
  });

  it('o gráfico semanal soma as reservas e preenche semanas vazias', async () => {
    const { body } = await overview().expect(200);
    expect(body.weekly).toHaveLength(12);
    const total = body.weekly.reduce(
      (sum: number, w: { reservations: number }) => sum + w.reservations,
      0,
    );
    // Passadas nas 12 semanas, sem cancelada nem demonstração (a futura depende do dia).
    expect(total).toBeGreaterThanOrEqual(6);
    expect(total).toBeLessThanOrEqual(7);
  });

  it('o período muda os totais', async () => {
    const { body } = await overview('?dias=90').expect(200);
    expect(body.totals).toMatchObject({
      reservations: 6,
      previousReservations: 0,
      bookedValue: 400.5,
      newPlayers: 3,
    });
    await overview('?dias=7').expect(400);
  });

  it('demonstração entra só quando se pede', async () => {
    const { body } = await overview('?demonstracao=true').expect(200);
    expect(body.totals.organizations).toBeGreaterThanOrEqual(7);
    expect(body.totals.bookedValue).toBeGreaterThan(5000);
    const items = await bySlug('?demonstracao=true');
    expect(items.demo.isDemo).toBe(true);
    expect((await bySlug()).demo).toBeUndefined();
  });

  it('lista: uma linha por cliente, com situação e contato do proprietário', async () => {
    const items = await bySlug();
    expect(items.ativa).toMatchObject({
      name: 'Arena ativa',
      situation: 'ACTIVE',
      units: 1,
      courts: 2,
      reservations: 3,
      bookedValue: 230.5,
      owner: { name: 'Dono ativa', email: 'ativa@numeros.test' },
    });
    expect(items.parada.situation).toBe('STALLED');
    expect(items['sem-preco']).toMatchObject({
      situation: 'INCOMPLETE',
      lastReservationAt: null,
    });
    expect(items.suspensa.situation).toBe('SUSPENDED');
    // Com horário marcado para depois, não está parada; e ainda não teve "última".
    expect(items.futura).toMatchObject({
      situation: 'ACTIVE',
      lastReservationAt: null,
      reservations: 0,
    });
  });

  it('filtra por situação e busca sem acento, com as contagens da busca', async () => {
    const stalled = await list('?situacao=STALLED').expect(200);
    expect(stalled.body.total).toBe(1);
    expect(stalled.body.situations.ACTIVE).toBe(2);
    const found = await list('?q=SEM-PREÇO').expect(200);
    expect(found.body.items.map((i: { slug: string }) => i.slug)).toEqual([
      'sem-preco',
    ]);
    expect(found.body.situations).toMatchObject({ INCOMPLETE: 1, ACTIVE: 0 });
    const byOwner = await list('?q=parada@numeros').expect(200);
    expect(byOwner.body.total).toBe(1);
    const beyond = await list('?pagina=9').expect(200);
    expect(beyond.body).toMatchObject({ pagina: 1, totalPaginas: 1 });
    await list('?situacao=QUALQUER').expect(400);
    await list('?pagina=0').expect(400);
  });

  it('nenhuma resposta traz cliente final, jogador ou anotação', async () => {
    const text = [
      (await overview('?demonstracao=true&dias=365').expect(200)).text,
      (await list('?demonstracao=true&dias=365').expect(200)).text,
    ].join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('o comando do servidor marca e desmarca demonstração', async () => {
    const lines: string[] = [];
    const run = (...args: string[]) =>
      runOrganizationCommand(owner, args, (line) => lines.push(line));
    await run('demo', 'parada', 'on');
    expect((await bySlug()).parada).toBeUndefined();
    await run('list');
    expect(lines.join('\n')).toContain('ACTIVE (demonstração) | parada');
    await run('demo', 'parada', 'off');
    expect((await bySlug()).parada).toBeDefined();
    await expect(run('demo', 'parada', 'talvez')).rejects.toThrow(/uso:/);
  });

  describe('no banco', () => {
    const call = () =>
      db.$queryRaw<unknown[]>`
        SELECT * FROM platform_organizations(now() - interval '60 days', now() - interval '30 days', now(), now(), now())`;

    it('as funções só respondem no escopo da plataforma', async () => {
      await expect(call()).resolves.toEqual([]);
      await expect(acrossTenants(call)).resolves.toEqual([]);
      expect((await asPlatform(call)).length).toBeGreaterThan(0);
    });

    it('fora das funções, a plataforma não lê reserva nem cliente', async () => {
      await asPlatform(async () => {
        expect(await db.reservation.count()).toBe(0);
        expect(await db.customer.count()).toBe(0);
        expect(await db.organization.count()).toBe(0);
        await expect(
          db.$queryRaw`SELECT "id" FROM "Reservation"`,
        ).resolves.toEqual([]);
      });
    });
  });
});
