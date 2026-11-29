/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
// Entrada do administrador da plataforma: dois passos, bloqueio, sessões e separação das arenas.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import type { PrismaClient } from '@prisma/client';
import { runPlatformAdminCommand } from '../src/cli/platform-admin';
import { totpCode, totpStep } from '../src/modules/platform/auth/totp';
import { PrismaService } from '../src/shared/database/prisma.service';
import {
  acrossTenants,
  asPlatform,
  asTenant,
} from '../src/shared/database/tenant-scope';
import {
  client,
  createTenant,
  createTestApp,
  type Api,
  type Tenant,
} from './helpers';

const USER = 'dono.plataforma';
const REFUSED = 'Usuário, senha ou código inválidos';

describe('acesso à plataforma', () => {
  let app: NestExpressApplication;
  let owner: PrismaClient;
  let db: PrismaService;
  let api: Api;
  let arena: Tenant;
  let password: string;
  let secret: string;

  const command = async (...args: string[]) => {
    const lines: string[] = [];
    await runPlatformAdminCommand(owner, args, (line) => lines.push(line));
    const value = (label: string) =>
      lines.find((l) => l.startsWith(label))?.slice(label.length) ?? '';
    return { lines, value };
  };
  const newCredentials = async (verb: 'create' | 'reset') => {
    const out = await command(
      verb,
      USER,
      ...(verb === 'create' ? ['Dono'] : []),
    );
    password = out.value('Senha provisória: ');
    secret = out.value('Chave do autenticador: ');
  };

  /** Libera o intervalo atual: no teste há várias entradas dentro dos mesmos 30 segundos. */
  const code = async () => {
    await owner.platformAdmin.update({
      where: { username: USER },
      data: { totpLastStep: null },
    });
    return totpCode(secret, totpStep(Date.now()));
  };
  const login = (pass = password, username = USER) =>
    api('post', '/platform/auth/login', undefined, {
      username,
      password: pass,
    });
  const challenge = async () =>
    (await login().expect(200)).body.challengeToken as string;
  const verify = (challengeToken: string, value: string) =>
    api('post', '/platform/auth/verify', undefined, {
      challengeToken,
      code: value,
    });
  const enter = async () =>
    (await verify(await challenge(), await code()).expect(200)).body
      .accessToken as string;
  const me = (token?: string) => api('get', '/platform/me', token);
  const unlock = () =>
    owner.platformAdmin.update({
      where: { username: USER },
      data: { failedAttempts: 0, lockedUntil: null },
    });

  beforeAll(async () => {
    ({ app, prisma: owner } = await createTestApp());
    // Um servidor só para as chamadas simultâneas (ver concurrency.e2e-spec.ts).
    await app.listen(0);
    db = app.get(PrismaService);
    api = client(app);
    arena = await createTenant(api, 'plat');
    await owner.platformAdmin.deleteMany();
    await newCredentials('create');
  }, 30_000);

  afterEach(async () => {
    await unlock();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sem as chaves no ambiente, a área não existe', async () => {
    const saved = process.env.PLATFORM_JWT_SECRET;
    delete process.env.PLATFORM_JWT_SECRET;
    try {
      await login().expect(404);
      await me('qualquer').expect(404);
    } finally {
      process.env.PLATFORM_JWT_SECRET = saved;
    }
  });

  it('não guarda senha nem chave do autenticador em texto', async () => {
    const row = await owner.platformAdmin.findUniqueOrThrow({
      where: { username: USER },
    });
    expect(row.passwordHash).not.toContain(password);
    expect(row.totpSecret).not.toContain(secret);
  });

  describe('entrar', () => {
    it('o usuário vale com maiúsculas e espaços em volta', async () => {
      await login(password, `  ${USER.toUpperCase()} `).expect(200);
    });

    it('senha e código certos abrem a sessão', async () => {
      const token = await enter();
      const res = await me(token).expect(200);
      expect(res.body).toEqual({ username: USER, name: 'Dono' });
    });

    it('só a senha não dá acesso a nada', async () => {
      const step1 = await login().expect(200);
      expect(step1.body.accessToken).toBeUndefined();
      await me(step1.body.challengeToken).expect(401);
    });

    it('a recusa é igual para usuário ou senha errados', async () => {
      const wrongPassword = await login('errada').expect(401);
      const wrongUser = await login(password, 'outro.usuario').expect(401);
      expect(wrongPassword.body.message).toBe(REFUSED);
      expect(wrongUser.body.message).toBe(REFUSED);
    });

    it('código errado é recusado', async () => {
      const right = await code();
      const wrong = right === '000000' ? '111111' : '000000';
      await verify(await challenge(), wrong).expect(401);
    });

    it('o mesmo código não vale duas vezes, nem em chamadas simultâneas', async () => {
      const value = await code();
      const tokens = await Promise.all([challenge(), challenge(), challenge()]);
      const results = await Promise.all(tokens.map((t) => verify(t, value)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 401, 401]);
      await verify(await challenge(), value).expect(401);
    });

    it('cinco senhas erradas bloqueiam, mesmo para quem sabe a certa', async () => {
      for (let i = 0; i < 5; i++) await login('errada').expect(401);
      const blocked = await login().expect(401);
      expect(blocked.body.message).toBe(REFUSED);
      await unlock();
      await login().expect(200);
    });

    it('tentativas simultâneas não passam do limite', async () => {
      await owner.auditLog
        .count({ where: { action: 'platform.login_failed' } })
        .then(async (before) => {
          await Promise.all(
            Array.from({ length: 15 }, () => login('errada').expect(401)),
          );
          const after = await owner.auditLog.count({
            where: { action: 'platform.login_failed' },
          });
          // Só cinco chegaram a ser conferidas; as outras bateram no limite.
          expect(after - before).toBe(5);
        });
      await login().expect(401);
    }, 30_000);

    it('senha certa não apaga as falhas de código', async () => {
      const right = await code();
      const wrong = right === '000000' ? '111111' : '000000';
      for (let i = 0; i < 4; i++) {
        await verify(await challenge(), wrong).expect(401);
      }
      await verify(await challenge(), wrong).expect(401);
      await login().expect(401);
    });

    it('códigos errados também bloqueiam, inclusive com comprovante já emitido', async () => {
      const ticket = await challenge();
      const right = await code();
      const wrong = right === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) await verify(ticket, wrong).expect(401);
      await verify(ticket, await code()).expect(401);
      await login().expect(401);
    });

    it('registra entradas, falhas e bloqueios, sem senha nem código', async () => {
      await owner.auditLog
        .findMany({
          where: { actorType: 'PLATFORM', action: { startsWith: 'platform.' } },
        })
        .then((rows) => {
          const actions = new Set(rows.map((r) => r.action));
          expect(actions).toEqual(
            new Set([
              'platform.login',
              'platform.login_failed',
              'platform.locked',
            ]),
          );
          const text = JSON.stringify(rows.map((r) => r.metadata));
          expect(text).not.toContain(password);
          expect(text).not.toContain('errada');
        });
    });
  });

  describe('sessão', () => {
    it('comprovante e sessão não se trocam de lugar', async () => {
      const token = await enter();
      await verify(token, await code()).expect(401);
    });

    it('sessão vencida ou assinada com outro segredo é recusada', async () => {
      const row = await owner.platformAdmin.findUniqueOrThrow({
        where: { username: USER },
      });
      const payload = {
        sub: row.id,
        sv: row.sessionVersion,
        purpose: 'platform',
      };
      const jwt = new JwtService({});
      const expired = jwt.sign(
        { ...payload, exp: Math.floor(Date.now() / 1000) - 10 },
        { secret: process.env.PLATFORM_JWT_SECRET },
      );
      const forged = jwt.sign(payload, { secret: process.env.JWT_SECRET });
      await me(expired).expect(401);
      await me(forged).expect(401);
      await me().expect(401);
    });

    it('token de arena não entra na plataforma, e o da plataforma não entra na arena', async () => {
      await me(arena.token).expect(401);
      await me(arena.staffToken).expect(401);
      const token = await enter();
      for (const path of [
        '/courts',
        '/auth/me',
        '/customers',
        '/me/reservations',
      ]) {
        await api('get', path, token).expect(401);
      }
    });

    it('sair derruba a sessão', async () => {
      const token = await enter();
      await api('post', '/platform/auth/logout', token).expect(204);
      await me(token).expect(401);
    });

    it('trocar a senha exige a atual e uma nova forte, e derruba a sessão', async () => {
      const token = await enter();
      const change = (currentPassword: string, newPassword: string) =>
        api('post', '/platform/auth/password', token, {
          currentPassword,
          newPassword,
        });
      await change(password, 'Curta-1x').expect(400);
      await change(password, '123456789012').expect(400);
      await change('errada', 'Senha-Nova-Bem-Longa-77').expect(400);
      await me(token).expect(200);
      await change(password, 'Senha-Nova-Bem-Longa-77').expect(204);
      await me(token).expect(401);
      await login().expect(401);
      password = 'Senha-Nova-Bem-Longa-77';
      await login().expect(200);
    });

    it('redefinir no servidor troca senha e autenticador e derruba as sessões', async () => {
      const token = await enter();
      const old = { password, secret };
      await newCredentials('reset');
      expect(secret).not.toBe(old.secret);
      await me(token).expect(401);
      await login(old.password).expect(401);
      await me(await enter()).expect(200);
    });

    it('conta desativada perde a sessão e não entra', async () => {
      const token = await enter();
      await command('disable', USER);
      await me(token).expect(401);
      await login().expect(401);
      await newCredentials('reset');
    });
  });

  describe('comando do servidor', () => {
    it('recusa repetir o usuário, usar um desconhecido ou omitir o nome', async () => {
      await expect(command('create', USER, 'Outro')).rejects.toThrow(/reset/);
      await expect(command('reset', 'ninguem')).rejects.toThrow();
      await expect(command('create', 'novo.admin')).rejects.toThrow(/nome/);
      await expect(command('apagar', USER)).rejects.toThrow(/uso:/);
      for (const invalid of ['ab', 'com espaço', 'e@mail.com', '.ponto']) {
        await expect(command('create', invalid, 'Nome')).rejects.toThrow(
          /Usuário inválido/,
        );
      }
    });

    it('lista sem mostrar segredos', async () => {
      const { lines } = await command('list');
      expect(lines).toEqual([`ativo | ${USER} | Dono`]);
    });
  });

  describe('no banco', () => {
    it('só o escopo da plataforma enxerga o administrador', async () => {
      const { organizationId } = await owner.court.findUniqueOrThrow({
        where: { id: arena.courtId },
      });
      expect(await db.platformAdmin.count()).toBe(0);
      expect(await acrossTenants(() => db.platformAdmin.count())).toBe(0);
      expect(
        await asTenant(organizationId, () => db.platformAdmin.count()),
      ).toBe(0);
      expect(await asPlatform(() => db.platformAdmin.count())).toBe(1);
    });

    it('o escopo da plataforma não enxerga dados de arena', async () => {
      await asPlatform(async () => {
        expect(await db.organization.count()).toBe(0);
        expect(await db.reservation.count()).toBe(0);
        expect(await db.customer.count()).toBe(0);
        expect(
          await db.auditLog.count({ where: { organizationId: { not: null } } }),
        ).toBe(0);
      });
    });

    it('a API não cria nem apaga administrador', async () => {
      await expect(
        asPlatform(() => db.platformAdmin.deleteMany()),
      ).rejects.toThrow(/permission denied/);
      await expect(
        asPlatform(() =>
          db.platformAdmin.create({
            data: {
              username: 'invasor',
              name: 'x',
              passwordHash: 'x',
              totpSecret: 'x',
            },
          }),
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it('a arena não vê o registro da plataforma', async () => {
      const { organizationId } = await owner.court.findUniqueOrThrow({
        where: { id: arena.courtId },
      });
      expect(
        await asTenant(organizationId, () =>
          db.auditLog.count({ where: { actorType: 'PLATFORM' } }),
        ),
      ).toBe(0);
    });
  });
});
