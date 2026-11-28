import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuthenticatedUser {
  sub: string;
  email?: string;
  phone?: string;
  role: string;
  ownerId?: string;
  permission?: string;
}

type TokenPayload = AuthenticatedUser & { iat?: number };

/** `iat` vem em segundos: compara no mesmo grão, para o login logo após a troca de senha valer. */
function issuedBefore(payload: TokenPayload, changedAt: Date | null): boolean {
  if (!changedAt) return false;
  return (payload.iat ?? 0) < Math.floor(changedAt.getTime() / 1000);
}

// Augmenting Express's Request type requires the `namespace` syntax it declares itself.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Token de acesso ausente');
    }

    let payload: TokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Token de acesso inválido ou expirado');
    }

    request.user = await this.revalidate(payload);
    return true;
  }

  /**
   * O token só prova quem é a pessoa. Se a conta ainda existe, está ativa e o que ela pode fazer
   * vêm do banco a cada requisição, para desativar ou rebaixar alguém valer na hora.
   */
  private async revalidate(payload: TokenPayload): Promise<AuthenticatedUser> {
    if (payload.role === 'STAFF') {
      const staff = await this.prisma.staffMember.findUnique({
        where: { id: payload.sub },
        select: {
          active: true,
          ownerId: true,
          permission: true,
          passwordChangedAt: true,
        },
      });
      if (!staff?.active || issuedBefore(payload, staff.passwordChangedAt)) {
        throw new UnauthorizedException('Sessão expirada');
      }
      return {
        ...payload,
        ownerId: staff.ownerId,
        permission: staff.permission,
      };
    }

    if (payload.role === 'COURT_OWNER') {
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { passwordChangedAt: true },
      });
      if (!user || issuedBefore(payload, user.passwordChangedAt)) {
        throw new UnauthorizedException('Sessão expirada');
      }
    }

    return payload;
  }

  private extractToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    return header.slice('Bearer '.length);
  }
}
