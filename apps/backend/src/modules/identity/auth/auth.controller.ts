import {
  Body,
  Controller,
  Get,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { ThemeInput } from '../../storefront/theme/theme.util';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtAuthGuard, type AuthenticatedUser } from './guards/jwt-auth.guard';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Audit } from '../../audit/audit.decorator';
import { CrossTenant } from '../../../shared/database/cross-tenant.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @CrossTenant()
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  getProfile(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentTenant() tenant: Tenant,
  ) {
    return this.authService.getProfile(user.sub, tenant);
  }

  @Audit('profile.update', { fieldNames: true })
  @Patch('me')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentTenant() tenant: Tenant,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(user.sub, tenant, dto);
  }

  @Post('me/theme/preview')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  previewTheme(@Body() input: ThemeInput) {
    return this.authService.previewTheme(input);
  }

  @Audit('theme.restore', { values: ['index'] })
  @Post('me/theme/restore')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Can('establishment:manage')
  restoreTheme(
    @CurrentTenant() tenant: Tenant,
    @Body('index', ParseIntPipe) index: number,
  ) {
    return this.authService.restoreTheme(tenant, index);
  }
}
