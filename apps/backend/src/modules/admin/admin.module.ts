import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminAuditController } from './admin-audit.controller';
import { AdminAuditService } from './admin-audit.service';
import { AdminGovernanceController } from './admin-governance.controller';
import { AdminGovernanceService } from './admin-governance.service';
import { AdminOperatorsController } from './admin-operators.controller';
import { AdminOperatorsService } from './admin-operators.service';
import { AdminPoliciesController } from './admin-policies.controller';
import { AdminPoliciesService } from './admin-policies.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

@Module({
  imports: [AuthModule],
  controllers: [
    AdminOperatorsController,
    AdminGovernanceController,
    AdminPoliciesController,
    AdminUsersController,
    AdminAuditController,
  ],
  providers: [
    AdminOperatorsService,
    AdminGovernanceService,
    AdminPoliciesService,
    AdminUsersService,
    AdminAuditService,
  ],
  exports: [AdminOperatorsService],
})
export class AdminModule {}
