import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CrossTenantInterceptor } from './cross-tenant.interceptor';
import {
  createPrismaService,
  PrismaConnection,
  PrismaService,
} from './prisma.service';

@Global()
@Module({
  providers: [
    { provide: PrismaService, useFactory: createPrismaService },
    PrismaConnection,
    { provide: APP_INTERCEPTOR, useClass: CrossTenantInterceptor },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
