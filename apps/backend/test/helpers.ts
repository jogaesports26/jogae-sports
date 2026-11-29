/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
// As respostas do supertest chegam sem tipo.
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaClient } from '@prisma/client';

export async function createTestApp() {
  // Estes testes apagam e criam dados: só rodam num banco com "test" no nome.
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/[^/?]*test[^/?]*(\?|$)/.test(url)) {
    throw new Error(
      'Use test/run-isolation.sh (o banco precisa ser de teste).',
    );
  }
  // O limite por IP não é o que está sendo testado.
  jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  configureApp(app);
  await app.init();
  // O teste prepara e confere os dados como dono; a API segue com o usuário restrito.
  const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
  const close = app.close.bind(app) as () => Promise<void>;
  app.close = async () => {
    await prisma.$disconnect();
    await close();
  };
  return { app, prisma };
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export function client(app: NestExpressApplication) {
  return (method: Method, path: string, token?: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
}

export type Api = ReturnType<typeof client>;

/** Daqui a `days` dias, na hora cheia informada. */
export function at(days: number, hour: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

export const day = (iso: string) => iso.slice(0, 10);

const PASSWORD = 'Quadra-Teste-9481';

/** Um cliente completo, criado pela própria API (como um dono faria na tela). */
export async function createTenant(api: Api, key: string) {
  const email = `dono-${key}@isolamento.test`;
  const owner = await api('post', '/auth/register', undefined, {
    name: `Dono ${key}`,
    email,
    password: PASSWORD,
  }).expect(201);
  const token: string = owner.body.accessToken;
  const slug = `arena-${key}`;
  await api('patch', '/auth/me', token, {
    establishmentName: `Arena ${key}`,
    establishmentSlug: slug,
  }).expect(200);

  const createCourt = async (name: string) => {
    const court = await api('post', '/courts', token, {
      name,
      sport: 'FUTSAL',
      surfaceType: 'SINTETICO',
    }).expect(201);
    await api('put', `/courts/${court.body.id}/price-rules`, token, {
      rules: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startMinute: 480,
        endMinute: 1320,
        pricePerHour: 100,
      })),
    }).expect(200);
    return court.body.id as string;
  };
  const courtId = await createCourt(`Quadra ${key}`);
  const secondCourtId = await createCourt(`Quadra ${key} 2`);

  const post = async (path: string, body: object) =>
    (await api('post', path, token, body).expect(201)).body;

  const instructor = await post('/instructors', { name: `Prof ${key}` });
  const coupon = await post('/coupons', {
    code: `CUPOM${key.toUpperCase()}`,
    discountType: 'FIXED',
    discountValue: 10,
  });
  const equipment = await post('/equipment', {
    name: `Bola ${key}`,
    pricePerUnit: 5,
  });
  const staffEmail = `equipe-${key}@isolamento.test`;
  const staff = await post('/staff', {
    name: `Equipe ${key}`,
    email: staffEmail,
    password: PASSWORD,
    permission: 'MANAGE_RESERVATIONS',
  });
  const staffLogin = await api('post', '/staff-auth/login', undefined, {
    email: staffEmail,
    password: PASSWORD,
  }).expect(201);

  const guestPhone = key === 'a' ? '85911110000' : '85922220000';
  const reservation = await post(`/courts/${courtId}/reservations`, {
    guestName: `Cliente balcão ${key}`,
    guestPhone,
    startsAt: at(3, 9),
    endsAt: at(3, 10),
  });
  const block = await post(`/courts/${courtId}/maintenance-blocks`, {
    startsAt: at(3, 20),
    endsAt: at(3, 21),
    reason: `Motivo interno ${key}`,
  });
  const waitlist = (
    await api('post', `/public/courts/${courtId}/waitlist`, undefined, {
      name: `Fila ${key}`,
      phone: '85933330000',
      startsAt: at(3, 9),
      endsAt: at(3, 10),
    }).expect(201)
  ).body;

  return {
    slug,
    email,
    password: PASSWORD,
    token,
    staffToken: staffLogin.body.accessToken as string,
    staffId: staff.id as string,
    courtId,
    secondCourtId,
    instructorId: instructor.id as string,
    couponId: coupon.id as string,
    couponCode: coupon.code as string,
    equipmentId: equipment.id as string,
    reservationId: reservation.id as string,
    blockId: block.id as string,
    waitlistId: waitlist.id as string,
    guestPhone,
  };
}

export type Tenant = Awaited<ReturnType<typeof createTenant>>;

export async function createPlayer(api: Api, phone: string) {
  const otp = await api('post', '/player-auth/request-otp', undefined, {
    phone,
  }).expect(200);
  const login = await api('post', '/player-auth/verify-otp', undefined, {
    phone,
    code: otp.body.devCode,
  }).expect(200);
  return {
    id: login.body.player.id as string,
    token: login.body.accessToken as string,
    phone,
  };
}
