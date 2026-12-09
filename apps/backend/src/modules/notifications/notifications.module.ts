import { Module } from '@nestjs/common';
import { FcmSenderService } from './fcm-sender.service';
import { NotificationQueueService } from './notification-queue.service';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [NotificationsController],
  providers: [FcmSenderService, NotificationQueueService],
  exports: [NotificationQueueService],
})
export class NotificationsModule {}
