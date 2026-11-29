import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

/**
 * Qual cliente o banco deve enxergar na operação em curso. Sem escopo declarado, as
 * políticas do banco (RLS) não devolvem linha nenhuma das tabelas de cliente.
 */
export type DatabaseScope =
  | { kind: 'tenant'; organizationId: string }
  /** Fluxos que atravessam clientes por natureza: páginas públicas, jogador, login e rotinas. */
  | { kind: 'all' }
  /** Só a conta do administrador da plataforma e o registro das entradas dele. */
  | { kind: 'platform' };

interface Store {
  scope?: DatabaseScope;
}

const storage = new AsyncLocalStorage<Store>();

export const currentScope = () => storage.getStore()?.scope;

/** Cada requisição começa sem escopo. */
export function requestScopeMiddleware(
  _req: Request,
  _res: Response,
  next: NextFunction,
) {
  storage.run({}, next);
}

/** Prende o resto da requisição ao cliente de quem está autenticado. */
export function scopeRequestToTenant(organizationId: string) {
  const store = storage.getStore();
  if (store) store.scope = { kind: 'tenant', organizationId };
}

/** Libera a requisição para atravessar clientes. Nunca desfaz o escopo de um cliente. */
export function scopeRequestToAll() {
  const store = storage.getStore();
  if (store && store.scope?.kind !== 'tenant') store.scope = { kind: 'all' };
}

/**
 * Executa um trecho que precisa enxergar todos os clientes. A espera acontece aqui dentro
 * porque as consultas do Prisma só rodam quando aguardadas.
 */
export function acrossTenants<T>(work: () => PromiseLike<T>): Promise<T> {
  return storage.run({ scope: { kind: 'all' } }, async () => await work());
}

/** Executa um trecho enxergando só o cliente informado. */
export function asTenant<T>(
  organizationId: string,
  work: () => PromiseLike<T>,
): Promise<T> {
  return storage.run(
    { scope: { kind: 'tenant', organizationId } },
    async () => await work(),
  );
}

/** Executa um trecho no escopo da plataforma: nenhuma tabela de cliente fica visível. */
export function asPlatform<T>(work: () => PromiseLike<T>): Promise<T> {
  return storage.run({ scope: { kind: 'platform' } }, async () => await work());
}
