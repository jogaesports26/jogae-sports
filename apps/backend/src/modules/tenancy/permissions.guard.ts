import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PERMISSION_KEY } from './can.decorator';
import { ROLE_PERMISSIONS, type Permission } from './permissions';

const READ_METHODS = ['GET', 'HEAD'];

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const request = context.switchToHttp().getRequest<Request>();
    const tenant = request.user?.tenant;

    if (
      !required ||
      !tenant ||
      !ROLE_PERMISSIONS[tenant.role].includes(required)
    ) {
      throw new ForbiddenException(
        'Você não tem permissão para acessar este recurso',
      );
    }
    if (
      tenant.status === 'SUSPENDED' &&
      !READ_METHODS.includes(request.method)
    ) {
      throw new ForbiddenException(
        'Conta suspensa: o painel está disponível só para consulta. Fale com o suporte do Jogaê.',
      );
    }
    return true;
  }
}
