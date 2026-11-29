import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CROSS_TENANT } from './cross-tenant.decorator';
import { scopeRequestToAll } from './tenant-scope';

@Injectable()
export class CrossTenantInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const crossTenant = this.reflector.getAllAndOverride<boolean>(
      CROSS_TENANT,
      [context.getHandler(), context.getClass()],
    );
    if (crossTenant) scopeRequestToAll();
    return next.handle();
  }
}
