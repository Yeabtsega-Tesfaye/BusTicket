import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ApprovedOperatorGuard } from './common/guards/approved-operator.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { TenantIsolationGuard } from './common/guards/tenant-isolation.guard';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BusesModule } from './modules/buses/buses.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { HoldsModule } from './modules/holds/holds.module';
import { LocationsModule } from './modules/locations/locations.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OperatorsModule } from './modules/operators/operators.module';
import { PassengersModule } from './modules/passengers/passengers.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { RefundsModule } from './modules/refunds/refunds.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RoutesModule } from './modules/routes/routes.module';
import { StaffModule } from './modules/staff/staff.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { TripsModule } from './modules/trips/trips.module';
import { VerificationModule } from './modules/verification/verification.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    DatabaseModule,
    AuditModule,
    AuthModule,
    HealthModule,
    LocationsModule,
    OperatorsModule,
    AdminModule,
    StaffModule,
    BusesModule,
    RoutesModule,
    TripsModule,
    HoldsModule,
    BookingsModule,
    PassengersModule,
    TicketsModule,
    NotificationsModule,
    PaymentsModule,
    VerificationModule,
    RefundsModule,
    ReportsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantIsolationGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ApprovedOperatorGuard,
    },
  ],
})
export class AppModule {}
