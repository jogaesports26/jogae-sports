import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PlatformLoginDto } from './dto/platform-login.dto';
import { PlatformPasswordDto } from './dto/platform-password.dto';
import { PlatformVerifyDto } from './dto/platform-verify.dto';
import {
  CurrentPlatformAdmin,
  PlatformAuthGuard,
} from './guards/platform-auth.guard';
import { PlatformEnabledGuard } from './guards/platform-enabled.guard';
import {
  PlatformAuthService,
  type PlatformSession,
} from './platform-auth.service';

@Controller('platform')
@UseGuards(PlatformEnabledGuard)
export class PlatformAuthController {
  constructor(private readonly auth: PlatformAuthService) {}

  @Post('auth/login')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: PlatformLoginDto) {
    return this.auth.login(dto.username, dto.password);
  }

  @Post('auth/verify')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  verify(@Body() dto: PlatformVerifyDto) {
    return this.auth.verify(dto.challengeToken, dto.code);
  }

  @Get('me')
  @UseGuards(PlatformAuthGuard)
  me(@CurrentPlatformAdmin() admin: PlatformSession) {
    return { username: admin.username, name: admin.name };
  }

  @Post('auth/logout')
  @UseGuards(PlatformAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@CurrentPlatformAdmin() admin: PlatformSession) {
    return this.auth.logout(admin.id);
  }

  @Post('auth/password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(PlatformAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @CurrentPlatformAdmin() admin: PlatformSession,
    @Body() dto: PlatformPasswordDto,
  ) {
    return this.auth.changePassword(
      admin.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }
}
