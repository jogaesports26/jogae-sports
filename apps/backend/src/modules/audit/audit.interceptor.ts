import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { mergeMap, Observable } from 'rxjs';
import { PrismaService } from '../../shared/database/prisma.service';
import { AUDIT_KEY, type AuditOptions } from './audit.decorator';

interface Recorded {
  id?: string;
  organizationId?: string;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Audit');

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const options = this.reflector.get<AuditOptions | undefined>(
      AUDIT_KEY,
      context.getHandler(),
    );
    if (!options) return next.handle();
    const request = context.switchToHttp().getRequest<Request>();

    // Só o que deu certo é registrado: erro passa direto.
    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        await this.record(options, request, result as Recorded | undefined);
        return result;
      }),
    );
  }

  private async record(
    options: AuditOptions,
    request: Request,
    result: Recorded | undefined,
  ) {
    const user = request.user;
    const params = request.params as Record<string, string>;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const metadata: Record<string, unknown> = {};
    if (params.courtId) metadata.courtId = params.courtId;
    for (const field of options.values ?? []) {
      if (body[field] !== undefined) metadata[field] = body[field];
    }
    if (options.fieldNames) metadata.fields = Object.keys(body).sort();

    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId:
            user?.tenant?.organizationId ?? result?.organizationId,
          actorType: user?.role === 'PLAYER' ? 'PLAYER' : 'USER',
          actorId: user?.sub,
          action: options.action,
          entityId: params.id ?? result?.id,
          metadata: metadata as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      // A ação já aconteceu: falha no registro não pode virar erro para quem usa.
      this.logger.error(
        `Não foi possível registrar ${options.action}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
