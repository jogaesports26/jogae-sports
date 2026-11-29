import { Module } from '@nestjs/common';
import { PlatformAuthGuard } from './auth/guards/platform-auth.guard';
import { PlatformAuthController } from './auth/platform-auth.controller';
import { PlatformAuthService } from './auth/platform-auth.service';

/** Área de quem opera o Jogaê (`/platform`). */
@Module({
  controllers: [PlatformAuthController],
  providers: [PlatformAuthService, PlatformAuthGuard],
})
export class PlatformModule {}
