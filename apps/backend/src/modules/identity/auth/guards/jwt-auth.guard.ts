import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../../../shared/database/prisma.service';
import {
  acrossTenants,
  scopeRequestToTenant,
} from '../../../../shared/database/tenant-scope';
import {
  permissionFromRole,
  STAFF_ROLES,
} from '../../../tenancy/staff/staff-permission';
import type { Tenant } from '../../../tenancy/tenant';

export interface AuthenticatedUser {
  sub: string;
  email?: string;
  phone?: string;
  role: string;
  permission?: string;
  /** Só para dono e equipe; vem do banco. */
  tenant?: Tenant;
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
    // Daqui em diante o banco só mostra o cliente de quem está autenticado.
    const tenant = request.user.tenant;
    if (tenant) scopeRequestToTenant(tenant.organizationId);
    return true;
  }

  /**
   * O token só prova quem é a pessoa. Se a conta ainda existe, está ativa e o que ela pode fazer
   * vêm do banco a cada requisição, para desativar ou rebaixar alguém valer na hora.
   */
  private async revalidate(payload: TokenPayload): Promise<AuthenticatedUser> {
    if (payload.role !== 'STAFF' && payload.role !== 'COURT_OWNER') {
      // Nunca aceita um cliente vindo dentro do token.
      return { ...payload, tenant: undefined };
    }

    const isStaff = payload.role === 'STAFF';
    // Descobrir de quem é a sessão precisa olhar os vínculos antes de existir um cliente.
    const user = await acrossTenants(() =>
      this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          role: true,
          passwordChangedAt: true,
          memberships: {
            // Cada porta aceita só os seus papéis: o painel do dono e o acesso da equipe.
            where: {
              active: true,
              role: { in: isStaff ? STAFF_ROLES : ['OWNER'] },
            },
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: {
              role: true,
              organization: {
                select: {
                  id: true,
                  status: true,
                  establishments: {
                    select: { id: true },
                    orderBy: { createdAt: 'asc' },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      }),
    );

    const membership = user?.memberships[0];
    if (
      !user ||
      user.role !== payload.role ||
      issuedBefore(payload, user.passwordChangedAt) ||
      // Funcionário sem vínculo ativo foi desativado: a sessão acaba.
      (isStaff && !membership)
    ) {
      throw new UnauthorizedException('Sessão expirada');
    }

    const unit = membership?.organization.establishments[0];
    return {
      ...payload,
      permission:
        isStaff && membership ? permissionFromRole(membership.role) : undefined,
      tenant:
        membership && unit
          ? {
              organizationId: membership.organization.id,
              establishmentId: unit.id,
              role: membership.role,
              status: membership.organization.status,
            }
          : undefined,
    };
  }

  private extractToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    return header.slice('Bearer '.length);
  }
}
