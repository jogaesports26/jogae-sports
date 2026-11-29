import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { seal } from '../modules/platform/auth/secret-box';
import { generateTotpSecret, totpUri } from '../modules/platform/auth/totp';
import { platformConfig } from '../modules/platform/platform-config';
import { BCRYPT_ROUNDS } from '../shared/security/bcrypt';

/**
 * Administrador da plataforma, só pelo servidor (não há rota na API para criar ou redefinir):
 *   node dist/cli/platform-admin.js list
 *   node dist/cli/platform-admin.js create <e-mail> "Nome"
 *   node dist/cli/platform-admin.js reset <e-mail>      nova senha e novo autenticador
 *   node dist/cli/platform-admin.js disable <e-mail>
 * A senha provisória e a chave do autenticador aparecem uma única vez.
 */
const USAGE =
  'uso: list | create <e-mail> "Nome" | reset <e-mail> | disable <e-mail>';

export async function runPlatformAdminCommand(
  prisma: PrismaClient,
  [command, rawEmail, ...rest]: string[],
  print: (line: string) => void,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  if (command === 'list') {
    const admins = await prisma.platformAdmin.findMany({
      orderBy: { createdAt: 'asc' },
    });
    for (const a of admins) {
      print([a.active ? 'ativo' : 'desativado', a.email, a.name].join(' | '));
    }
    if (admins.length === 0) print('Nenhum administrador.');
    return;
  }

  const email = rawEmail?.trim().toLowerCase();
  if (
    !email?.includes('@') ||
    !['create', 'reset', 'disable'].includes(command)
  ) {
    throw new Error(USAGE);
  }
  const existing = await prisma.platformAdmin.findUnique({ where: { email } });
  if (command === 'create' && existing) {
    throw new Error('Já existe um administrador com esse e-mail (use reset)');
  }
  if (command !== 'create' && !existing) {
    throw new Error('Nenhum administrador com esse e-mail');
  }
  const record = (action: string, adminId: string) =>
    prisma.auditLog.create({
      data: { actorType: 'SYSTEM', action, entityId: adminId, metadata: {} },
    });

  if (command === 'disable') {
    await prisma.platformAdmin.update({
      where: { email },
      data: { active: false, sessionVersion: { increment: 1 } },
    });
    await record('platform.admin.disable', existing!.id);
    print(`${email}: desativado`);
    return;
  }

  const config = platformConfig(env);
  if (!config) {
    throw new Error(
      'Defina PLATFORM_JWT_SECRET e PLATFORM_TOTP_KEY (32+ caracteres, diferentes de JWT_SECRET)',
    );
  }
  const name = rest.join(' ').trim();
  if (command === 'create' && !name)
    throw new Error('Informe o nome entre aspas');

  const password = randomBytes(15).toString('base64url');
  const secret = generateTotpSecret();
  const credentials = {
    passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    totpSecret: seal(secret, config.totpKey),
    totpLastStep: null,
    failedAttempts: 0,
    lockedUntil: null,
    active: true,
  };
  const admin =
    command === 'create'
      ? await prisma.platformAdmin.create({
          data: { email, name, ...credentials },
        })
      : await prisma.platformAdmin.update({
          where: { email },
          data: { ...credentials, sessionVersion: { increment: 1 } },
        });
  await record(`platform.admin.${command}`, admin.id);

  print(`Administrador: ${email}`);
  print(`Senha provisória: ${password}`);
  print(`Chave do autenticador: ${secret}`);
  print(`Endereço para o autenticador: ${totpUri(secret, email)}`);
  print(
    'Guarde agora: nada disso é mostrado de novo. Troque a senha no primeiro acesso.',
  );
}

if (require.main === module) {
  // Comando de operação: usa a conexão de dono, sem as restrições da API.
  const prisma = new PrismaClient({
    datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
  });
  runPlatformAdminCommand(prisma, process.argv.slice(2), (line) =>
    console.log(line),
  )
    .catch((error: Error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
