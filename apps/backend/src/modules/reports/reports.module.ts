import { Module } from '@nestjs/common';
import { TripsModule } from '../trips/trips.module';
import { AdminReportsController } from './admin-reports.controller';
import { OperatorReportsController } from './operator-reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [TripsModule],
  controllers: [OperatorReportsController, AdminReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
