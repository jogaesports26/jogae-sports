import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Tenant } from './tenant';

export function requireTenant(request: Pick<Request, 'user'>): Tenant {
  const tenant = request.user?.tenant;
  // Um filtro com id vazio seria ignorado pelo Prisma e mostraria dados de todos: nega antes.
  if (!tenant?.organizationId || !tenant.establishmentId) {
    throw new ForbiddenException('Conta sem estabelecimento ativo');
  }
  return tenant;
}

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Tenant =>
    requireTenant(ctx.switchToHttp().getRequest<Request>()),
);
