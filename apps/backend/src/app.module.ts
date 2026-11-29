import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { HealthController } from './shared/health/health.controller';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './shared/database/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/identity/auth/auth.module';
import { CourtsModule } from './modules/courts/courts.module';
import { BookingModule } from './modules/booking/booking.module';
import { ReportsModule } from './modules/reports/reports.module';
import { StorefrontModule } from './modules/storefront/storefront.module';
import { PlayerAuthModule } from './modules/identity/player-auth/player-auth.module';
import { CepModule } from './integrations/cep/cep.module';
import { WeatherModule } from './integrations/weather/weather.module';
import { ChatModule } from './modules/assistant/chat.module';
import { ReviewsModule } from './modules/engagement/reviews/reviews.module';
import { CustomersModule } from './modules/customers/customers.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { WaitlistModule } from './modules/engagement/waitlist/waitlist.module';
import { InstructorsModule } from './modules/catalog/instructors/instructors.module';
import { CouponsModule } from './modules/catalog/coupons/coupons.module';
import { EquipmentModule } from './modules/catalog/equipment/equipment.module';
import { StaffModule } from './modules/tenancy/staff/staff.module';
import { StaffAuthModule } from './modules/identity/staff-auth/staff-auth.module';
import { PlatformModule } from './modules/platform/platform.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    // Limite global por IP; login, OTP e chat têm limites mais apertados via @Throttle.
    ThrottlerModule.forRoot({
      errorMessage:
        'Muitas requisições em pouco tempo. Aguarde um minuto e tente de novo.',
      throttlers: [{ ttl: 60_000, limit: 120 }],
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    CourtsModule,
    BookingModule,
    StorefrontModule,
    ReportsModule,
    PlayerAuthModule,
    CepModule,
    WeatherModule,
    ChatModule,
    ReviewsModule,
    CustomersModule,
    NotificationsModule,
    WaitlistModule,
    InstructorsModule,
    CouponsModule,
    EquipmentModule,
    StaffModule,
    StaffAuthModule,
    PlatformModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
