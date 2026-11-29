import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { requestScopeMiddleware } from './shared/database/tenant-scope';
import { PrismaExceptionFilter } from './shared/http/prisma-exception.filter';
import { resolveCorsOrigins, resolveTrustProxy } from './shared/config/env';

const IMAGE_ROUTES = /^\/(courts|auth\/me)(\/|$)/;

/** Configuração HTTP da API, usada pela subida (main.ts) e pelos testes contra banco real. */
export function configureApp(app: NestExpressApplication): void {
  // Atrás de proxy reverso (Caddy) o IP real vem do X-Forwarded-For; o throttler precisa dele.
  app.set('trust proxy', resolveTrustProxy());

  // A API é JSON consumida de outra origem em alguns ambientes: CORP cross-origin evita bloquear o fetch.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // Fotos de quadra/capa/logo chegam como data URL (base64) já redimensionada no frontend: só as
  // rotas de quadras e de perfil/tema aceitam corpo grande; o resto fica no padrão de 100kb.
  const largeJson = json({ limit: '10mb' });
  const smallJson = json({ limit: '100kb' });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (IMAGE_ROUTES.test(req.path) ? largeJson : smallJson)(req, res, next),
  );

  // Depois da leitura do corpo, para o contexto da requisição não se perder no caminho.
  app.use(requestScopeMiddleware);

  app.enableCors({ origin: resolveCorsOrigins() });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new PrismaExceptionFilter(httpAdapter));
}
