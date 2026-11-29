import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { scopedClient } from './scoped-client';

/**
 * Acesso ao banco. O que o Nest injeta é um cliente que declara o escopo de cliente em
 * cada operação (ver `scoped-client.ts`); esta classe é o tipo e o nome da injeção.
 */
export abstract class PrismaService extends PrismaClient {}

export const createPrismaService = () =>
  scopedClient(new PrismaClient()) as PrismaService;

/** Abre e fecha a conexão junto com a aplicação. */
@Injectable()
export class PrismaConnection implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Database');

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.prisma.$connect();
    const [role] = await this.prisma.$queryRaw<{ unrestricted: boolean }[]>`
      SELECT r.rolsuper OR r.rolbypassrls OR EXISTS (
        SELECT 1 FROM pg_tables t
        WHERE t.schemaname = 'public' AND t.tablename = 'Court' AND t.tableowner = r.rolname
      ) AS "unrestricted"
      FROM pg_roles r WHERE r.rolname = current_user`;
    if (role?.unrestricted) {
      this.logger.warn(
        'Isolamento no banco (RLS) INATIVO: a API está conectada com um papel que ignora as políticas. Aponte DATABASE_URL para jogae_app.',
      );
    }
  }

  async onModuleDestroy() {
    await this.prisma.$disconnect();
  }
}
