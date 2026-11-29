/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/unbound-method */
// Isolamento no próprio banco (RLS): vale mesmo que o código esqueça o filtro de cliente.
import { ModulesContainer } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import { PrismaService } from '../src/shared/database/prisma.service';
import { acrossTenants, asTenant } from '../src/shared/database/tenant-scope';
import { CROSS_TENANT } from '../src/shared/database/cross-tenant.decorator';
import { InstructorsService } from '../src/modules/catalog/instructors/instructors.service';
import { ReservationReminderScheduler } from '../src/modules/notifications/reservation-reminder.scheduler';
import {
  at,
  client,
  createPlayer,
  createTenant,
  createTestApp,
  type Api,
  type Tenant,
} from './helpers';

/** Tabelas de identidade, sem dono: a mesma pessoa pode estar em várias organizações. */
const WITHOUT_RLS = [
  'OtpCode',
  'PasswordResetToken',
  'Player',
  'User',
  '_prisma_migrations',
];

const TENANT_MODELS = [
  'organization',
  'establishment',
  'court',
  'priceRule',
  'reservation',
  'reservationEquipment',
  'coupon',
  'equipment',
  'instructor',
  'customer',
  'membership',
  'maintenanceBlock',
  'recurringMaintenanceBlock',
  'waitlist',
  'review',
  'auditLog',
] as const;

describe('isolamento no banco (RLS)', () => {
  let app: NestExpressApplication;
  let owner: PrismaClient;
  let db: PrismaService;
  let api: Api;
  let a: Tenant;
  let b: Tenant;
  let orgA: string;
  let orgB: string;

  const organizationOf = async (courtId: string) =>
    (await owner.court.findUniqueOrThrow({ where: { id: courtId } }))
      .organizationId;

  beforeAll(async () => {
    ({ app, prisma: owner } = await createTestApp());
    // Um servidor só para os pedidos simultâneos (ver concurrency.e2e-spec.ts).
    await app.listen(0);
    db = app.get(PrismaService);
    api = client(app);
    a = await createTenant(api, 'rlsa');
    b = await createTenant(api, 'rlsb');
    orgA = await organizationOf(a.courtId);
    orgB = await organizationOf(b.courtId);

    // Uma linha de cada tabela de cliente, para a conferência não passar por estar vazia.
    for (const [tenant, organizationId] of [
      [a, orgA],
      [b, orgB],
    ] as const) {
      await owner.recurringMaintenanceBlock.create({
        data: {
          courtId: tenant.courtId,
          dayOfWeek: 0,
          startMinute: 480,
          endMinute: 540,
        },
      });
      await owner.reservationEquipment.create({
        data: {
          organizationId,
          reservationId: tenant.reservationId,
          equipmentId: tenant.equipmentId,
          name: 'Bola',
          unitPrice: 5,
          quantity: 1,
        },
      });
      const player = await owner.player.create({
        data: { phone: tenant === a ? '85900000001' : '85900000002' },
      });
      await owner.review.create({
        data: {
          reservationId: tenant.reservationId,
          courtId: tenant.courtId,
          playerId: player.id,
          rating: 5,
        },
      });
    }
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  const count = (model: (typeof TENANT_MODELS)[number], using: any) =>
    using[model].count() as Promise<number>;

  describe('o usuário da API', () => {
    it('não é superusuário, não ignora as políticas e não é dono das tabelas', async () => {
      const [role] = await db.$queryRaw<
        { name: string; super: boolean; bypass: boolean; owns: bigint }[]
      >`SELECT current_user AS "name", rolsuper AS "super", rolbypassrls AS "bypass",
          (SELECT count(*) FROM pg_tables WHERE tableowner = current_user) AS "owns"
        FROM pg_roles WHERE rolname = current_user`;
      expect(role).toEqual({
        name: 'jogae_app',
        super: false,
        bypass: false,
        owns: 0n,
      });
    });

    it('toda tabela tem políticas, menos as de identidade', async () => {
      const tables = await owner.$queryRaw<
        { name: string; rls: boolean; policies: bigint }[]
      >`SELECT c.relname AS "name", c.relrowsecurity AS "rls",
          (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS "policies"
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`;
      // Tabela nova sem política faz este teste falhar.
      expect(
        tables
          .filter((t) => !t.rls)
          .map((t) => t.name)
          .sort(),
      ).toEqual([...WITHOUT_RLS].sort());
      expect(tables.filter((t) => t.rls && t.policies === 0n)).toEqual([]);
    });

    it('não altera a própria restrição nem o histórico de migrações', async () => {
      await expect(
        db.$executeRawUnsafe('ALTER TABLE "Court" DISABLE ROW LEVEL SECURITY'),
      ).rejects.toThrow();
      await expect(
        db.$queryRawUnsafe('SELECT * FROM "_prisma_migrations"'),
      ).rejects.toThrow(/permission denied/);
      await expect(
        acrossTenants(() => db.auditLog.deleteMany()),
      ).rejects.toThrow(/permission denied/);
    });
  });

  describe('sem escopo declarado', () => {
    it.each(TENANT_MODELS)('não enxerga nada em %s', async (model) => {
      expect(await count(model, owner)).toBeGreaterThan(0);
      expect(await count(model, db)).toBe(0);
    });

    it('não grava, nem por SQL direto ou transação', async () => {
      await expect(
        db.coupon.create({
          data: {
            organizationId: orgA,
            code: 'SEMESCOPO',
            discountType: 'FIXED',
            discountValue: 1,
          },
        }),
      ).rejects.toThrow(/row-level security/);
      expect(await db.$executeRaw`UPDATE "Court" SET "name" = 'x'`).toBe(0);
      expect(await db.$transaction((tx) => tx.court.count())).toBe(0);
    });
  });

  describe('com o escopo de um cliente', () => {
    const inA = <T>(work: () => PromiseLike<T>) => asTenant(orgA, work);

    it.each(TENANT_MODELS)(
      '%s: consulta sem filtro traz só as próprias linhas',
      async (model) => {
        const mine = await inA(() => count(model, db));
        const theirs = await asTenant(orgB, () => count(model, db));
        expect(mine).toBeGreaterThan(0);
        expect(theirs).toBeGreaterThan(0);
        expect(mine + theirs).toBeLessThanOrEqual(await count(model, owner));
      },
    );

    it('ler o outro cliente pelo id não devolve nada', async () => {
      await expect(
        inA(() => db.court.findUnique({ where: { id: b.courtId } })),
      ).resolves.toBeNull();
      await expect(
        inA(() => db.priceRule.findMany({ where: { courtId: b.courtId } })),
      ).resolves.toEqual([]);
      await expect(
        inA(
          () =>
            db.$queryRaw`SELECT "id" FROM "Reservation" WHERE "organizationId" = ${orgB}`,
        ),
      ).resolves.toEqual([]);
    });

    it('vale dentro de transação interativa e com relações incluídas', async () => {
      const courts = await inA(() =>
        db.$transaction((tx) =>
          tx.court.findMany({ include: { establishment: true } }),
        ),
      );
      expect(new Set(courts.map((c) => c.organizationId))).toEqual(
        new Set([orgA]),
      );
    });

    it('não altera nem apaga o que é do outro', async () => {
      const rulesBefore = await owner.priceRule.count({
        where: { courtId: b.courtId },
      });
      await expect(
        inA(() =>
          db.court.updateMany({
            where: { id: b.courtId },
            data: { name: 'invadida' },
          }),
        ),
      ).resolves.toEqual({ count: 0 });
      await expect(
        inA(() => db.priceRule.deleteMany({ where: { courtId: b.courtId } })),
      ).resolves.toEqual({ count: 0 });
      await expect(
        inA(() =>
          db.organization.update({
            where: { id: orgB },
            data: { status: 'SUSPENDED' },
          }),
        ),
      ).rejects.toThrow();
      await inA(() => db.$executeRaw`UPDATE "Court" SET "hasLighting" = true`);

      const theirs = await owner.court.findUniqueOrThrow({
        where: { id: b.courtId },
      });
      expect(theirs.name).not.toBe('invadida');
      expect(theirs.hasLighting).toBe(false);
      expect(
        await owner.priceRule.count({ where: { courtId: b.courtId } }),
      ).toBe(rulesBefore);
    });

    it('não cria linha em nome do outro', async () => {
      await expect(
        inA(() =>
          db.coupon.create({
            data: {
              organizationId: orgB,
              code: 'ALHEIO',
              discountType: 'FIXED',
              discountValue: 1,
            },
          }),
        ),
      ).rejects.toThrow(/row-level security/);
      await expect(
        inA(() =>
          db.priceRule.create({
            data: {
              courtId: b.courtId,
              dayOfWeek: 1,
              startMinute: 0,
              endMinute: 60,
              pricePerHour: 1,
            },
          }),
        ),
      ).rejects.toThrow(/row-level security/);
      await expect(
        inA(() =>
          db.equipment.update({
            where: { id: a.equipmentId },
            data: { courts: { connect: { id: b.courtId } } },
          }),
        ),
      ).rejects.toThrow();
    });

    it('não move uma linha própria para o outro', async () => {
      await expect(
        inA(() =>
          db.coupon.update({
            where: { id: a.couponId },
            data: { organizationId: orgB },
          }),
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it('o escopo não vaza para a operação seguinte da mesma conexão', async () => {
      await inA(() => db.court.findMany());
      for (let i = 0; i < 10; i++) expect(await db.court.count()).toBe(0);
    });
  });

  describe('um esquecimento no código não vaza dados pela API', () => {
    beforeEach(() => {
      jest
        .spyOn(InstructorsService.prototype, 'findAllByOwner')
        .mockImplementation(function (this: any) {
          // Sem filtro de cliente, de propósito.
          return this.prisma.instructor.findMany();
        });
    });
    afterEach(() => {
      jest.mocked(InstructorsService.prototype.findAllByOwner).mockRestore();
    });

    const names = async (tenant: Tenant) =>
      (await api('get', '/instructors', tenant.token).expect(200)).body.map(
        (i: { name: string }) => i.name,
      ) as string[];

    it('cada painel continua vendo só o que é seu', async () => {
      expect(await names(a)).toEqual(['Prof rlsa']);
      expect(await names(b)).toEqual(['Prof rlsb']);
    });

    it('pedidos simultâneos não trocam de cliente', async () => {
      const results = await Promise.all(
        Array.from({ length: 40 }, (_, i) => names(i % 2 ? b : a)),
      );
      results.forEach((list, i) =>
        expect(list).toEqual([i % 2 ? 'Prof rlsb' : 'Prof rlsa']),
      );
    });
  });

  describe('o que atravessa clientes continua funcionando', () => {
    it('números e páginas públicas', async () => {
      const stats = await api('get', '/public/stats').expect(200);
      expect(Object.values(stats.body).every((v) => Number(v) > 0)).toBe(true);

      const store = await api(
        'get',
        `/public/estabelecimentos/${a.slug}`,
      ).expect(200);
      expect(store.body.courts).toHaveLength(2);
      await api('get', `/public/estabelecimentos/${a.slug}/theme`).expect(200);

      const court = await api('get', `/public/courts/${a.courtId}`).expect(200);
      expect(court.body.owner.establishmentName).toBe('Arena rlsa');
      const reviews = await api(
        'get',
        `/public/courts/${a.courtId}/reviews`,
      ).expect(200);
      expect(reviews.body).toHaveLength(1);
      const equipment = await api(
        'get',
        `/public/courts/${a.courtId}/equipment`,
      ).expect(200);
      expect(equipment.body).toHaveLength(1);
      await api(
        'post',
        `/public/courts/${a.courtId}/coupons/validate`,
        undefined,
        { code: a.couponCode },
      ).expect(201);
    });

    it('jogador reserva em duas arenas, vê as duas e avalia', async () => {
      const player = await createPlayer(api, '85977770000');
      for (const tenant of [a, b]) {
        await api(
          'post',
          `/public/courts/${tenant.courtId}/reservations`,
          player.token,
          { startsAt: at(5, 14), endsAt: at(5, 15) },
        ).expect(201);
      }
      const mine = await api('get', '/me/reservations', player.token).expect(
        200,
      );
      expect(mine.body).toHaveLength(2);
      const [first] = mine.body;
      expect(first.court.owner.establishmentName).toMatch(/Arena rls/);

      await owner.reservation.update({
        where: { id: first.id },
        data: { startsAt: at(-2, 14), endsAt: at(-2, 15), status: 'COMPLETED' },
      });
      await api('post', `/me/reservations/${first.id}/review`, player.token, {
        rating: 4,
      }).expect(201);
    });

    it('a rotina de lembretes alcança todos os clientes', async () => {
      const startsAt = new Date(Date.now() + 30 * 60_000);
      const endsAt = new Date(startsAt.getTime() + 3600_000);
      const ids: string[] = [];
      for (const [tenant, organizationId] of [
        [a, orgA],
        [b, orgB],
      ] as const) {
        const row = await owner.reservation.create({
          data: {
            organizationId,
            courtId: tenant.secondCourtId,
            guestPhone: '85988887777',
            startsAt,
            endsAt,
            priceSnapshot: 100,
          },
        });
        ids.push(row.id);
      }
      await app.get(ReservationReminderScheduler).sendUpcomingReminders();
      expect(
        await owner.reservation.count({
          where: { id: { in: ids }, reminderSentAt: { not: null } },
        }),
      ).toBe(2);
    });
  });

  it('toda rota que usa o banco diz de onde vem o escopo', () => {
    // Rotas que não leem tabela de cliente (ou só tabelas de identidade).
    const noTenantData = [
      'AppController.getHello',
      'HealthController.check',
      'CepController',
      'WeatherController',
      'AuthController.login',
      'AuthController.forgotPassword',
      'AuthController.resetPassword',
      'PlayerAuthController',
      // Entrada do administrador: declara o próprio escopo, que não vê tabela de cliente.
      'PlatformAuthController',
    ];
    const undeclared: string[] = [];
    const both: string[] = [];
    for (const module of app
      .get(ModulesContainer, { strict: false })
      .values()) {
      for (const { metatype } of module.controllers.values()) {
        const type = metatype as { name: string; prototype: any };
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          const handler = type.prototype[name];
          if (
            name === 'constructor' ||
            Reflect.getMetadata('method', handler) === undefined
          ) {
            continue;
          }
          const guards = [
            ...(Reflect.getMetadata('__guards__', type) ?? []),
            ...(Reflect.getMetadata('__guards__', handler) ?? []),
          ].map((g: { name: string }) => g.name);
          const tenant = guards.includes('PermissionsGuard');
          // A plataforma não declara escopo de arena: lê só pelas funções dela.
          const platform = guards.includes('PlatformAuthGuard');
          const cross = Boolean(
            Reflect.getMetadata(CROSS_TENANT, handler) ??
            Reflect.getMetadata(CROSS_TENANT, type),
          );
          const id = `${type.name}.${name}`;
          if ((tenant || platform) && cross) both.push(id);
          const exempt =
            noTenantData.includes(id) || noTenantData.includes(type.name);
          if (!tenant && !platform && !cross && !exempt) undeclared.push(id);
        }
      }
    }
    expect(both).toEqual([]);
    expect(undeclared).toEqual([]);
  });
});
