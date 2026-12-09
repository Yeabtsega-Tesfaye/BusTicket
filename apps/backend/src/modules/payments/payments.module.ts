import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TicketsModule } from '../tickets/tickets.module';
import { ChapaClientService } from './chapa-client.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { WebhooksController } from './webhooks.controller';

@Module({
  imports: [TicketsModule, NotificationsModule],
  controllers: [PaymentsController, WebhooksController],
  providers: [ChapaClientService, PaymentsService],
  exports: [ChapaClientService, PaymentsService],
})
export class PaymentsModule {}
