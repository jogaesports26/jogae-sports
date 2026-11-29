/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call */
// As respostas do supertest chegam sem tipo.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/shared/database/prisma.service';
import { Api, Tenant, client, createTenant, createTestApp } from './helpers';

describe('contexto de cliente vindo do banco', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let api: Api;
  let a: Tenant;
  let b: Tenant;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await app.listen(0);
    api = client(app);
    a = await createTenant(api, 'x');
    b = await createTenant(api, 'y');
  });

  afterAll(async () => {
    await app.close();
  });

  const ids = async (path: string, token: string) =>
    (await api('get', path, token).expect(200)).body.map(
      (row: { id: string }) => row.id,
    );

  it('quem enxerga a quadra é a unidade gravada nela', async () => {
    const target = await prisma.court.findUniqueOrThrow({
      where: { id: a.courtId },
    });
    const moved = await prisma.court.findUniqueOrThrow({
      where: { id: b.secondCourtId },
    });
    // Troca a unidade direto no banco (a quadra escolhida não tem reservas).
    await prisma.court.update({
      where: { id: moved.id },
      data: {
        organizationId: target.organizationId,
        establishmentId: target.establishmentId,
      },
    });

    expect(await ids('/courts', a.token)).toContain(moved.id);
    expect(await ids('/courts', b.token)).not.toContain(moved.id);
    await api('get', `/courts/${moved.id}`, b.token).expect(404);
    await api('get', `/courts/${moved.id}`, a.token).expect(200);

    await prisma.court.update({
      where: { id: moved.id },
      data: {
        organizationId: moved.organizationId,
        establishmentId: moved.establishmentId,
      },
    });
  });

  it('desativar o vínculo tira o painel na hora, com o mesmo token', async () => {
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: b.email },
    });
    await prisma.membership.updateMany({
      where: { userId: owner.id },
      data: { active: false },
    });

    for (const path of ['/courts', '/customers', '/coupons', '/equipment']) {
      await api('get', path, b.token).expect(403);
    }
    // O outro cliente segue normal.
    await api('get', '/courts', a.token).expect(200);

    await prisma.membership.updateMany({
      where: { userId: owner.id },
      data: { active: true },
    });
    await api('get', '/courts', b.token).expect(200);
  });
});
