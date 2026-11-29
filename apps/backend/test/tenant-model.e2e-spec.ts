// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/shared/database/prisma.service';
import {
  Api,
  Tenant,
  at,
  client,
  createTenant,
  createTestApp,
} from './helpers';

/** O que a API grava no modelo multi-cliente e o que o banco recusa sozinho. */
describe('organização, estabelecimento e equipe', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let api: Api;
  let a: Tenant;
  let b: Tenant;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = client(app);
    a = await createTenant(api, 'd');
    b = await createTenant(api, 'e');
  });

  afterAll(async () => {
    await app.close();
  });

  const unitOf = (slug: string) =>
    prisma.establishment.findUniqueOrThrow({
      where: { slug },
      include: {
        organization: { include: { memberships: { include: { user: true } } } },
      },
    });

  it('cada cadastro ganha organização, estabelecimento e vínculo de proprietário', async () => {
    const unit = await unitOf(a.slug);
    expect(unit.name).toBe('Arena d');
    expect(unit.organization.name).toBe('Arena d');
    expect(
      unit.organization.memberships.map((m) => [m.user.email, m.role]),
    ).toEqual(expect.arrayContaining([[a.email, 'OWNER']]));
  });

  it('quadra, instrutor, equipamento e cupom nascem no cliente certo', async () => {
    const unit = await unitOf(a.slug);
    const expected = {
      organizationId: unit.organizationId,
      establishmentId: unit.id,
    };
    for (const row of [
      await prisma.court.findUniqueOrThrow({ where: { id: a.courtId } }),
      await prisma.instructor.findUniqueOrThrow({
        where: { id: a.instructorId },
      }),
      await prisma.equipment.findUniqueOrThrow({
        where: { id: a.equipmentId },
      }),
    ]) {
      expect(row).toMatchObject(expected);
    }
    for (const row of [
      await prisma.coupon.findUniqueOrThrow({ where: { id: a.couponId } }),
      await prisma.reservation.findUniqueOrThrow({
        where: { id: a.reservationId },
      }),
    ]) {
      expect(row.organizationId).toBe(unit.organizationId);
    }
  });

  it('funcionário é uma pessoa com vínculo, e cada um entra pela própria porta', async () => {
    const unit = await unitOf(a.slug);
    const staff = await prisma.user.findUniqueOrThrow({
      where: { id: a.staffId },
      include: { memberships: true },
    });
    expect(staff.role).toBe('STAFF');
    expect(staff.memberships).toEqual([
      expect.objectContaining({
        organizationId: unit.organizationId,
        role: 'ATTENDANT',
        active: true,
      }),
    ]);
    await api('post', '/auth/login', undefined, {
      email: staff.email,
      password: a.password,
    }).expect(401);
    await api('post', '/staff-auth/login', undefined, {
      email: a.email,
      password: a.password,
    }).expect(401);

    const list = await api('get', '/staff', a.token).expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({
        id: staff.id,
        email: staff.email,
        permission: 'MANAGE_RESERVATIONS',
        active: true,
      }),
    ]);
  });

  it('o e-mail de um funcionário não pode virar outra conta', async () => {
    const staff = await prisma.user.findUniqueOrThrow({
      where: { id: b.staffId },
    });
    const account = {
      name: 'Outro',
      email: staff.email,
      password: b.password,
    };
    await api('post', '/auth/register', undefined, account).expect(409);
    await api('post', '/staff', a.token, account).expect(409);
  });

  it('mudar o perfil atualiza o estabelecimento sem duplicar nada', async () => {
    await api('patch', '/auth/me', a.token, {
      establishmentName: 'Arena Nova',
      establishmentSlug: 'arena-nova',
      amenities: ['Estacionamento'],
    }).expect(200);
    const profile = await api('get', '/auth/me', a.token).expect(200);
    expect(profile.body).toMatchObject({
      establishmentName: 'Arena Nova',
      establishmentSlug: 'arena-nova',
    });
    const unit = await unitOf('arena-nova');
    expect(unit).toMatchObject({ amenities: ['Estacionamento'] });
    expect(unit.organization.name).toBe('Arena Nova');
    expect(
      await prisma.establishment.count({
        where: { organizationId: unit.organizationId },
      }),
    ).toBe(1);
    await api('patch', '/auth/me', a.token, {
      establishmentSlug: a.slug,
    }).expect(200);
  });

  describe('proteções do próprio banco (sem passar pela API)', () => {
    it('recusa quadra numa unidade de outro cliente', async () => {
      const other = await unitOf(b.slug);
      await expect(
        prisma.court.update({
          where: { id: a.courtId },
          data: { establishmentId: other.id },
        }),
      ).rejects.toThrow();
    });

    it.each([
      ['cupom', () => ({ couponId: b.couponId })],
      ['instrutor', () => ({ instructorId: b.instructorId })],
      ['quadra', () => ({ courtId: b.secondCourtId })],
    ])('recusa reserva com %s de outro cliente', async (_caso, data) => {
      await expect(
        prisma.reservation.update({
          where: { id: a.reservationId },
          data: data(),
        }),
      ).rejects.toThrow(/Foreign key/);
    });

    it('recusa equipamento de outro cliente na reserva', async () => {
      const unit = await unitOf(a.slug);
      await expect(
        prisma.reservationEquipment.create({
          data: {
            organizationId: unit.organizationId,
            reservationId: a.reservationId,
            equipmentId: b.equipmentId,
            name: 'x',
            unitPrice: 1,
            quantity: 1,
          },
        }),
      ).rejects.toThrow(/Foreign key/);
    });

    it('recusa ligar equipamento a quadra de outra unidade', async () => {
      await expect(
        prisma.equipment.update({
          where: { id: a.equipmentId },
          data: { courts: { connect: { id: b.courtId } } },
        }),
      ).rejects.toThrow();
    });

    const insert = async (hours: [number, number], status = 'CONFIRMED') => {
      const unit = await unitOf(a.slug);
      return prisma.reservation.create({
        data: {
          organizationId: unit.organizationId,
          courtId: a.secondCourtId,
          startsAt: at(12, hours[0]),
          endsAt: at(12, hours[1]),
          status: status as 'CONFIRMED',
          priceSnapshot: 1,
        },
      });
    };

    it('recusa reserva sobreposta, aceita encostada e ignora cancelada', async () => {
      await insert([9, 11]);
      await expect(insert([10, 12])).rejects.toThrow(/Reservation_no_overlap/);
      await insert([10, 12], 'CANCELLED');
      await insert([11, 12]);
    });

    it('recusa reserva que termina antes de começar', async () => {
      await expect(insert([15, 14])).rejects.toThrow(
        /Reservation_period_check/,
      );
    });

    it('a data volta no mesmo instante em que foi gravada', async () => {
      const row = await insert([18, 19]);
      const stored = await prisma.reservation.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(stored.startsAt.toISOString()).toBe(at(12, 18));
    });
  });
});
