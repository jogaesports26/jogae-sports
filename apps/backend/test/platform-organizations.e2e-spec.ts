/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
// Ficha do cliente, histórico, suspensão e reativação feitas pela plataforma.
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import { runPlatformAdminCommand } from '../src/cli/platform-admin';
import { totpCode, totpStep } from '../src/modules/platform/auth/totp';
import { PrismaService } from '../src/shared/database/prisma.service';
import { acrossTenants, asPlatform } from '../src/shared/database/tenant-scope';
import {
  at,
  client,
  createPlayer,
  createTenant,
  createTestApp,
  type Api,
  type Tenant,
} from './helpers';

const EMAIL = 'ficha@plataforma.test';

describe('ficha e suspensão pela plataforma', () => {
  let app: NestExpressApplication;
  let owner: PrismaClient;
  let db: PrismaService;
  let api: Api;
  let token: string;
  let a: Tenant;
  let b: Tenant;
  let orgA: string;
  let orgB: string;
  let player: Awaited<ReturnType<typeof createPlayer>>;

  const organizationOf = async (tenant: Tenant) =>
    (await owner.court.findUniqueOrThrow({ where: { id: tenant.courtId } }))
      .organizationId;
  const base = (id: string) => `/platform/organizations/${id}`;
  const detail = async (id: string) =>
    (await api('get', base(id), token).expect(200)).body;
  const history = async (id: string) =>
    (await api('get', `${base(id)}/history`, token).expect(200)).body as {
      action: string;
      actor: string;
      reason: string | null;
    }[];
  const change = (id: string, verb: string, reason?: string) =>
    api('post', `${base(id)}/${verb}`, token, { reason });
  const book = (tenant: Tenant, hour: number) =>
    api('post', `/public/courts/${tenant.courtId}/reservations`, player.token, {
      startsAt: at(6, hour),
      endsAt: at(6, hour + 1),
    });

  beforeAll(async () => {
    ({ app, prisma: owner } = await createTestApp());
    await app.listen(0);
    db = app.get(PrismaService);
    api = client(app);
    a = await createTenant(api, 'fichaa');
    b = await createTenant(api, 'fichab');
    orgA = await organizationOf(a);
    orgB = await organizationOf(b);
    player = await createPlayer(api, '85966660001');
    // Uma ação sobre reserva, que não pode aparecer no histórico da plataforma.
    await api(
      'delete',
      `/courts/${a.courtId}/reservations/${a.reservationId}`,
      a.token,
    ).expect(200);

    const lines: string[] = [];
    await runPlatformAdminCommand(owner, ['create', EMAIL, 'Dono'], (line) =>
      lines.push(line),
    );
    const value = (label: string) =>
      lines.find((l) => l.startsWith(label))!.slice(label.length);
    const step1 = await api('post', '/platform/auth/login', undefined, {
      email: EMAIL,
      password: value('Senha provisória: '),
    }).expect(200);
    const step2 = await api('post', '/platform/auth/verify', undefined, {
      challengeToken: step1.body.challengeToken,
      code: totpCode(value('Chave do autenticador: '), totpStep(Date.now())),
    }).expect(200);
    token = step2.body.accessToken;
  }, 60_000);

  afterAll(async () => {
    await owner.platformAdmin.deleteMany({ where: { email: EMAIL } });
    await app.close();
  });

  it('arena nenhuma alcança a ficha nem suspende', async () => {
    for (const session of [undefined, a.token, b.token, a.staffToken]) {
      await api('get', base(orgB), session).expect(401);
      await api('get', `${base(orgB)}/history`, session).expect(401);
      await api('post', `${base(orgB)}/suspend`, session, {
        reason: 'invasão',
      }).expect(401);
    }
    expect(
      (await owner.organization.findUniqueOrThrow({ where: { id: orgB } }))
        .status,
    ).toBe('ACTIVE');
  });

  it('mostra a estrutura, a equipe e o uso', async () => {
    const body = await detail(orgA);
    expect(body).toMatchObject({
      id: orgA,
      slug: a.slug,
      owner: { email: a.email },
      suspension: null,
      usage: { days: 30 },
      team: { OWNER: 1, ADMIN: 0, ATTENDANT: 1, VIEWER: 0 },
    });
    expect(body.units).toHaveLength(1);
    expect(body.units[0].courts).toEqual([
      { name: 'Quadra fichaa', sport: 'FUTSAL', active: true, priced: true },
      { name: 'Quadra fichaa 2', sport: 'FUTSAL', active: true, priced: true },
    ]);
  });

  it('não devolve cliente final, reserva nem dados de outra arena', async () => {
    const text = [
      JSON.stringify(await detail(orgA)),
      JSON.stringify(await history(orgA)),
    ].join('');
    for (const secret of [
      a.guestPhone,
      'Cliente balcão',
      a.reservationId,
      'Motivo interno',
      b.slug,
      b.email,
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('o histórico tem quem fez o quê, sem ações sobre reservas', async () => {
    const entries = await history(orgA);
    const actions = entries.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining(['coupon.create', 'staff.create', 'court.prices']),
    );
    expect(actions.some((x) => x.startsWith('reservation.'))).toBe(false);
    expect(
      await owner.auditLog.count({
        where: { organizationId: orgA, action: 'reservation.cancel' },
      }),
    ).toBe(1);
    expect(entries.every((e) => e.actor === 'OWNER')).toBe(true);
    expect(entries.every((e) => e.reason === null)).toBe(true);
    expect(Object.keys(entries[0]).sort()).toEqual([
      'action',
      'actor',
      'at',
      'reason',
    ]);
  });

  it('suspender para as reservas, e reativar devolve', async () => {
    await book(a, 9).expect(201);
    await change(orgA, 'suspend', '  pagamento em aberto  ').expect(200);

    await book(a, 11).expect(403);
    await api('post', `/courts/${a.courtId}/reservations`, a.token, {
      guestName: 'Balcão',
      guestPhone: '85900001111',
      startsAt: at(6, 13),
      endsAt: at(6, 14),
    }).expect(403);
    // O painel continua consultando; o vizinho não é afetado.
    await api('get', '/courts', a.token).expect(200);
    await book(b, 11).expect(201);

    const suspended = await detail(orgA);
    expect(suspended.situation).toBe('SUSPENDED');
    expect(suspended.suspension.reason).toBe('pagamento em aberto');

    await change(orgA, 'activate', 'pagamento feito').expect(200);
    await book(a, 15).expect(201);
    expect((await detail(orgA)).suspension).toBeNull();

    const [last, previous] = await history(orgA);
    expect(last).toMatchObject({
      action: 'organization.activate',
      actor: 'PLATFORM',
      reason: 'pagamento feito',
    });
    expect(previous).toMatchObject({
      action: 'organization.suspend',
      reason: 'pagamento em aberto',
    });
  });

  it('exige motivo e não repete o registro', async () => {
    await change(orgB, 'suspend').expect(400);
    await change(orgB, 'suspend', '   ').expect(400);
    await change(orgB, 'activate', 'não estava suspensa').expect(409);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => change(orgB, 'suspend', 'ao mesmo tempo')),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect(
      await owner.auditLog.count({
        where: { organizationId: orgB, action: 'organization.suspend' },
      }),
    ).toBe(1);
    await change(orgB, 'activate', 'fim do teste').expect(200);
  });

  it('cliente inexistente responde 404 sem gravar nada', async () => {
    await api('get', base('nao-existe'), token).expect(404);
    await api('get', `${base('nao-existe')}/history`, token).expect(404);
    await change('nao-existe', 'suspend', 'motivo').expect(404);
    expect(
      await owner.auditLog.count({ where: { organizationId: 'nao-existe' } }),
    ).toBe(0);
  });

  it('as funções da ficha só respondem no escopo da plataforma', async () => {
    const structure = () =>
      db.$queryRaw<{ data: unknown }[]>`
        SELECT platform_organization(${orgA}) AS "data"`;
    const log = () =>
      db.$queryRaw<unknown[]>`SELECT * FROM platform_history(${orgA}, 10)`;
    await expect(acrossTenants(structure)).resolves.toEqual([{ data: null }]);
    await expect(acrossTenants(log)).resolves.toEqual([]);
    expect((await asPlatform(structure))[0].data).not.toBeNull();
    expect((await asPlatform(log)).length).toBeGreaterThan(0);
  });
});
