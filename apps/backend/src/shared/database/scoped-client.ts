import type { Prisma, PrismaClient } from '@prisma/client';
import { currentScope, type DatabaseScope } from './tenant-scope';

/** Grava o escopo nas variáveis que as políticas leem; vale só até o fim da transação. */
function declareScope(
  db: PrismaClient | Prisma.TransactionClient,
  scope: DatabaseScope,
) {
  const organizationId = scope.kind === 'tenant' ? scope.organizationId : '';
  const mode = scope.kind === 'tenant' ? '' : scope.kind;
  return db.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true), set_config('app.scope', ${mode}, true)`;
}

/**
 * Devolve um cliente do Prisma em que toda operação declara o escopo ao banco:
 * - operação avulsa: vai numa transação junto com a declaração;
 * - transação interativa: a declaração é o primeiro comando dela.
 * Transação em lista não é aceita (a API não usa).
 */
export function scopedClient<C extends PrismaClient>(base: C): C {
  const extended = base.$extends({
    query: {
      async $allOperations({ args, query }) {
        const scope = currentScope();
        if (!scope) return query(args) as Promise<unknown>;
        const results: unknown[] = await base.$transaction([
          declareScope(base, scope),
          query(args) as Prisma.PrismaPromise<unknown>,
        ]);
        return results[1];
      },
    },
  });

  function transaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: Parameters<PrismaClient['$transaction']>[1],
  ): Promise<T> {
    if (typeof work !== 'function') {
      throw new Error(
        'Use a transação interativa: $transaction(async (tx) => …)',
      );
    }
    const scope = currentScope();
    return base.$transaction(async (tx) => {
      if (scope) await declareScope(tx, scope);
      return work(tx);
    }, options);
  }

  return new Proxy(extended, {
    get(target, property) {
      if (property === '$transaction') return transaction;
      const value = Reflect.get(target, property) as unknown;
      return typeof value === 'function'
        ? (value.bind(target) as unknown)
        : value;
    },
  }) as unknown as C;
}
