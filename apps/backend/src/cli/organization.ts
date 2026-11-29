import { PrismaClient, type OrganizationStatus } from '@prisma/client';

/**
 * Administração de clientes pelo servidor (não há rota na API para isso):
 *   node dist/cli/organization.js list
 *   node dist/cli/organization.js suspend <slug> "motivo"
 *   node dist/cli/organization.js activate <slug> "motivo"
 *   node dist/cli/organization.js history <slug>
 *   node dist/cli/organization.js demo <slug> on|off     conta de demonstração, fora dos números
 */
const USAGE =
  'uso: list | suspend <slug> "motivo" | activate <slug> "motivo" | history <slug> | demo <slug> on|off';

export async function runOrganizationCommand(
  prisma: PrismaClient,
  [command, slug, ...rest]: string[],
  print: (line: string) => void,
): Promise<void> {
  if (command === 'list') {
    const units = await prisma.establishment.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        organization: { select: { name: true, status: true, isDemo: true } },
        _count: { select: { courts: true } },
      },
    });
    for (const unit of units) {
      print(
        [
          unit.organization.isDemo
            ? `${unit.organization.status} (demonstração)`
            : unit.organization.status,
          unit.slug ?? '(sem link)',
          unit.organization.name,
          `${unit._count.courts} quadra(s)`,
        ].join(' | '),
      );
    }
    return;
  }

  if (!slug || !['suspend', 'activate', 'history', 'demo'].includes(command)) {
    throw new Error(USAGE);
  }
  const unit = await prisma.establishment.findUnique({
    where: { slug },
    select: { organizationId: true },
  });
  if (!unit) throw new Error(`Nenhum estabelecimento com o link "${slug}"`);
  const { organizationId } = unit;

  if (command === 'history') {
    const entries = await prisma.auditLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    for (const e of entries) {
      print(
        [
          e.createdAt.toISOString(),
          e.actorType,
          e.actorId ?? '-',
          e.action,
          e.entityId ?? '-',
          JSON.stringify(e.metadata ?? {}),
        ].join(' | '),
      );
    }
    if (entries.length === 0) print('Nenhum registro.');
    return;
  }

  if (command === 'demo') {
    const value = rest[0];
    if (value !== 'on' && value !== 'off') throw new Error(USAGE);
    await prisma.organization.update({
      where: { id: organizationId },
      data: { isDemo: value === 'on' },
    });
    print(`${slug}: demonstração ${value === 'on' ? 'sim' : 'não'}`);
    return;
  }

  const reason = rest.join(' ').trim();
  if (!reason) throw new Error('Informe o motivo entre aspas');
  const status: OrganizationStatus =
    command === 'suspend' ? 'SUSPENDED' : 'ACTIVE';

  await prisma.$transaction([
    prisma.organization.update({
      where: { id: organizationId },
      data: { status },
    }),
    prisma.auditLog.create({
      data: {
        organizationId,
        actorType: 'SYSTEM',
        action: `organization.${command}`,
        entityId: organizationId,
        metadata: { reason },
      },
    }),
  ]);
  print(`${slug}: ${status}`);
}

if (require.main === module) {
  // Comando de operação: usa a conexão de dono, sem as restrições da API.
  const prisma = new PrismaClient({
    datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
  });
  runOrganizationCommand(prisma, process.argv.slice(2), (line) =>
    console.log(line),
  )
    .catch((error: Error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
