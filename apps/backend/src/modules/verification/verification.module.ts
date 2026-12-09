import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TicketsModule } from '../tickets/tickets.module';
import { OfflineController } from './offline.controller';
import { OfflineSyncService } from './offline-sync.service';
import { OperatorConflictsController } from './operator-conflicts.controller';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Module({
  imports: [TicketsModule, NotificationsModule],
  controllers: [
    VerificationController,
    OfflineController,
    OperatorConflictsController,
  ],
  providers: [VerificationService, OfflineSyncService],
  exports: [VerificationService, OfflineSyncService],
})
export class VerificationModule {}
