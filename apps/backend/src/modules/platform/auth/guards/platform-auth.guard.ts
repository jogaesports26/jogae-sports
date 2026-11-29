import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  PlatformAuthService,
  type PlatformSession,
} from '../platform-auth.service';

type PlatformRequest = Request & { platformAdmin?: PlatformSession };

/**
 * Só a sessão da plataforma entra. Não define `request.user` nem escopo de banco: uma
 * consulta direta a dados de arena numa rota da plataforma volta vazia.
 */
@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(private readonly auth: PlatformAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<PlatformRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de acesso ausente');
    }
    request.platformAdmin = await this.auth.session(
      header.slice('Bearer '.length),
    );
    return true;
  }
}

export const CurrentPlatformAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<PlatformRequest>().platformAdmin,
);
