import { Module } from '@nestjs/common';
import { TicketCryptoService } from './ticket-crypto.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  controllers: [TicketsController],
  providers: [TicketCryptoService, TicketsService],
  exports: [TicketCryptoService, TicketsService],
})
export class TicketsModule {}
