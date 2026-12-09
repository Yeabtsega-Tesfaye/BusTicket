import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StaffAssignmentsController } from './staff-assignments.controller';
import { StaffAssignmentsService } from './staff-assignments.service';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

@Module({
  imports: [AuthModule],
  controllers: [StaffController, StaffAssignmentsController],
  providers: [StaffService, StaffAssignmentsService],
  exports: [StaffService, StaffAssignmentsService],
})
export class StaffModule {}
