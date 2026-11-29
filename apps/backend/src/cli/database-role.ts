import { PrismaClient } from '@prisma/client';

/** Papel restrito criado pela migração de isolamento; é com ele que a API conecta. */
export const APP_ROLE = 'jogae_app';

/**
 * Libera o login do papel da API com a senha que está em DATABASE_URL, usando a conexão de
 * dono (DIRECT_URL). Roda na subida, depois das migrações. Não imprime endereço nem senha.
 */
export async function prepareApplicationRole(
  env: { DATABASE_URL?: string; DIRECT_URL?: string },
  print: (line: string) => void,
): Promise<void> {
  const app = new URL(env.DATABASE_URL ?? '');
  const owner = new URL(env.DIRECT_URL ?? env.DATABASE_URL ?? '');
  const user = decodeURIComponent(app.username);

  if (user === decodeURIComponent(owner.username)) {
    print(
      'AVISO: DATABASE_URL usa o mesmo usuário de DIRECT_URL; o isolamento no banco fica inativo.',
    );
    return;
  }
  if (user !== APP_ROLE) {
    throw new Error(`DATABASE_URL precisa usar o usuário ${APP_ROLE}`);
  }
  const password = decodeURIComponent(app.password);
  if (password.length < 16) {
    throw new Error(
      'A senha do usuário da API precisa de 16 caracteres ou mais',
    );
  }

  const prisma = new PrismaClient({ datasourceUrl: owner.toString() });
  try {
    // O PostgreSQL não aceita parâmetro em ALTER ROLE: o próprio banco faz o escape.
    const [{ command }] = await prisma.$queryRaw<{ command: string }[]>`
      SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', ${APP_ROLE}::text, ${password}::text) AS "command"`;
    await prisma.$executeRawUnsafe(command);
    print(`Usuário ${APP_ROLE} pronto.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  prepareApplicationRole(process.env, (line) => console.log(line)).catch(
    (error: Error) => {
      // A mensagem do Prisma pode repetir o comando, que contém a senha.
      console.error(
        error.message.includes('ALTER ROLE')
          ? 'Falha ao preparar o usuário da API.'
          : error.message,
      );
      process.exitCode = 1;
    },
  );
}
