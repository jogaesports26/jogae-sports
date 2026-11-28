/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/prisma/prisma.service';
import { Api, Tenant, client, createTenant, createTestApp } from './helpers';

/** Etapa 2: o modelo novo acompanha o que a API atual grava (gatilhos da migração). */
describe('organização e estabelecimento em sincronia', () => {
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

  const tenantOf = (email: string) =>
    prisma.user.findUniqueOrThrow({
      where: { email },
      include: {
        legacyOrganization: true,
        legacyEstablishment: true,
        memberships: true,
      },
    });

  it('cada cadastro ganha organização, estabelecimento e vínculo de proprietário', async () => {
    const owner = await tenantOf(a.email);
    expect(owner.legacyOrganization?.name).toBe('Arena d');
    expect(owner.legacyEstablishment).toMatchObject({
      organizationId: owner.legacyOrganization?.id,
      slug: a.slug,
      name: 'Arena d',
    });
    expect(owner.memberships).toEqual([
      expect.objectContaining({
        organizationId: owner.legacyOrganization?.id,
        role: 'OWNER',
        active: true,
      }),
    ]);
  });

  it('quadra, instrutor, equipamento e cupom nascem no cliente certo', async () => {
    const owner = await tenantOf(a.email);
    const expected = {
      organizationId: owner.legacyOrganization!.id,
      establishmentId: owner.legacyEstablishment!.id,
    };
    const where = { ownerId: owner.id };
    for (const rows of [
      await prisma.court.findMany({ where }),
      await prisma.instructor.findMany({ where }),
      await prisma.equipment.findMany({ where }),
    ]) {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row).toMatchObject(expected);
    }
    const coupons = await prisma.coupon.findMany({ where });
    expect(coupons.map((c) => c.organizationId)).toEqual([
      expected.organizationId,
    ]);
  });

  it('mudar o perfil atualiza o estabelecimento sem duplicar nada', async () => {
    await api('patch', '/auth/me', a.token, {
      establishmentName: 'Arena Nova',
      establishmentSlug: 'arena-nova',
      amenities: ['Estacionamento'],
    }).expect(200);
    const owner = await tenantOf(a.email);
    expect(owner.legacyEstablishment).toMatchObject({
      name: 'Arena Nova',
      slug: 'arena-nova',
      amenities: ['Estacionamento'],
    });
    expect(owner.memberships).toHaveLength(1);
    expect(
      await prisma.establishment.count({ where: { legacyOwnerId: owner.id } }),
    ).toBe(1);
  });

  it('o banco recusa ligar uma quadra a um estabelecimento de outro cliente', async () => {
    const other = await tenantOf(b.email);
    await expect(
      prisma.court.update({
        where: { id: a.courtId },
        data: { establishmentId: other.legacyEstablishment!.id },
      }),
    ).rejects.toThrow(/Foreign key/);
  });
});
