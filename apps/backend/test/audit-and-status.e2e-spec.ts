/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { runOrganizationCommand } from '../src/cli/organization';
import type { PrismaClient } from '@prisma/client';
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

describe('registro de ações e cliente suspenso', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let api: Api;
  let a: Tenant;
  let b: Tenant;
  let player: Awaited<ReturnType<typeof createPlayer>>;
  let playerReservation: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await app.listen(0);
    api = client(app);
    a = await createTenant(api, 'f');
    b = await createTenant(api, 'g');
    player = await createPlayer(api, '85955556666');
    playerReservation = (
      await api(
        'post',
        `/public/courts/${a.courtId}/reservations`,
        player.token,
        { startsAt: at(15, 10), endsAt: at(15, 11) },
      ).expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const organizationOf = async (slug: string) =>
    (await prisma.establishment.findUniqueOrThrow({ where: { slug } }))
      .organizationId;
  const entries = async (slug: string, action: string) =>
    prisma.auditLog.findMany({
      where: { organizationId: await organizationOf(slug), action },
      orderBy: { createdAt: 'desc' },
    });
  const command = async (...args: string[]) => {
    const lines: string[] = [];
    await runOrganizationCommand(prisma, args, (line) => lines.push(line));
    return lines;
  };

  describe('registro', () => {
    it('grava preço, equipe e cupom no cliente certo, sem senha', async () => {
      await api('put', `/courts/${a.courtId}/price-rules`, a.token, {
        rules: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startMinute: 480,
          endMinute: 1320,
          pricePerHour: 120,
        })),
      }).expect(200);
      await api('patch', `/staff/${a.staffId}`, a.token, {
        permission: 'VIEW_ONLY',
        password: 'Outra-Senha-2468',
      }).expect(200);

      const [price] = await entries(a.slug, 'court.prices');
      expect(price).toMatchObject({ actorType: 'USER', entityId: a.courtId });
      expect(JSON.stringify(price.metadata)).toContain('120');
      const [staff] = await entries(a.slug, 'staff.update');
      expect(staff.entityId).toBe(a.staffId);
      expect(staff.metadata).toMatchObject({ permission: 'VIEW_ONLY' });
      expect(JSON.stringify(staff)).not.toContain('Outra-Senha');
      // O outro cliente só tem os registros do próprio cadastro (uma vez por quadra).
      const others = await entries(b.slug, 'court.prices');
      expect(others).toHaveLength(2);
      // Só o conteúdo registrado: "120" aparece por acaso em ids e datas.
      expect(JSON.stringify(others.map((e) => e.metadata))).not.toContain(
        '120',
      );
    });

    it('anotação do cliente não vai para o registro, só o nome do campo', async () => {
      const list = await api('get', '/customers', a.token).expect(200);
      await api('patch', `/customers/${list.body.items[0].id}`, a.token, {
        notes: 'texto reservado',
      }).expect(200);
      const [entry] = await entries(a.slug, 'customer.update');
      expect(entry.metadata).toEqual({ fields: ['notes'] });
    });

    it('ação negada não é registrada', async () => {
      const before = await prisma.auditLog.count();
      await api('delete', `/courts/${b.courtId}`, a.token).expect(404);
      await api('patch', `/staff/${b.staffId}`, a.token, {
        active: false,
      }).expect(404);
      expect(await prisma.auditLog.count()).toBe(before);
    });

    it('cancelamento do jogador entra no cliente da quadra', async () => {
      const created = await api(
        'post',
        `/public/courts/${b.courtId}/reservations`,
        player.token,
        { startsAt: at(16, 10), endsAt: at(16, 11) },
      ).expect(201);
      await api(
        'delete',
        `/me/reservations/${created.body.id}`,
        player.token,
      ).expect(200);
      const [entry] = await entries(b.slug, 'reservation.cancel');
      expect(entry).toMatchObject({
        actorType: 'PLAYER',
        actorId: player.id,
        entityId: created.body.id,
      });
    });

    it('o banco não deixa alterar nem apagar o registro', async () => {
      const entry = await prisma.auditLog.findFirstOrThrow();
      await expect(
        prisma.auditLog.update({
          where: { id: entry.id },
          data: { action: 'x' },
        }),
      ).rejects.toThrow(/somente de inser/);
      await expect(
        prisma.auditLog.delete({ where: { id: entry.id } }),
      ).rejects.toThrow(/somente de inser/);
    });
  });

  describe('cliente suspenso', () => {
    beforeAll(async () => {
      expect(await command('suspend', a.slug, 'teste')).toEqual([
        `${a.slug}: SUSPENDED`,
      ]);
    });

    it('o painel consulta, mas não altera, com o mesmo login', async () => {
      for (const path of ['/courts', '/customers', '/auth/me', '/staff']) {
        await api('get', path, a.token).expect(200);
      }
      const denied = await api('post', '/courts', a.token, {
        name: 'Nova',
        sport: 'FUTSAL',
        surfaceType: 'SINTETICO',
      }).expect(403);
      expect(denied.body.message).toContain('Conta suspensa');
      await api('patch', '/auth/me', a.token, {
        establishmentName: 'x',
      }).expect(403);
      await api(
        'delete',
        `/courts/${a.courtId}/reservations/${a.reservationId}`,
        a.token,
      ).expect(403);
    });

    it('a lojinha abre, mas não recebe reserva, remarcação nem fila', async () => {
      await api('get', `/public/estabelecimentos/${a.slug}`).expect(200);
      await api(
        'get',
        `/public/courts/${a.courtId}/agenda?weekStart=${day(at(0, 12))}`,
      ).expect(200);
      const slot = { startsAt: at(17, 10), endsAt: at(17, 11) };
      const denied = await api(
        'post',
        `/public/courts/${a.courtId}/reservations`,
        player.token,
        slot,
      ).expect(403);
      expect(denied.body.message).toContain('não está aceitando reservas');
      await api(
        'patch',
        `/me/reservations/${playerReservation}/reschedule`,
        player.token,
        slot,
      ).expect(403);
      await api('post', `/public/courts/${a.courtId}/waitlist`, undefined, {
        name: 'Fila',
        phone: '85933330000',
        ...slot,
      }).expect(403);
      // O jogador ainda pode desistir.
      await api(
        'delete',
        `/me/reservations/${playerReservation}`,
        player.token,
      ).expect(200);
    });

    it('os outros clientes seguem normais e nada é apagado', async () => {
      await api('post', '/coupons', b.token, {
        code: 'SEGUE',
        discountType: 'FIXED',
        discountValue: 1,
      }).expect(201);
      expect(
        await prisma.court.count({
          where: { organizationId: await organizationOf(a.slug) },
        }),
      ).toBe(2);
    });

    it('reativar devolve tudo, e o histórico mostra os dois', async () => {
      await command('activate', a.slug, 'pagamento', 'regularizado');
      await api('patch', '/auth/me', a.token, {
        aboutDescription: 'voltou',
      }).expect(200);
      const history = (await command('history', a.slug)).join('\n');
      expect(history).toContain('organization.suspend');
      expect(history).toContain('pagamento regularizado');
    });

    it('o comando exige motivo e um link que exista', async () => {
      await expect(command('suspend', a.slug)).rejects.toThrow('motivo');
      await expect(command('suspend', 'nao-existe', 'x')).rejects.toThrow(
        'Nenhum estabelecimento',
      );
      await expect(command('apagar', a.slug, 'x')).rejects.toThrow('uso:');
      expect((await command('list')).join('\n')).toContain(a.slug);
    });
  });
});
