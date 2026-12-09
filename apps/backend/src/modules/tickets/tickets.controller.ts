import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { ElectronicTicketDto } from './dto/tickets.dto';
import { TicketsService } from './tickets.service';

@ApiTags('15. Electronic Tickets')
@ApiBearerAuth('BearerAuth')
@Roles('PASSENGER')
@Controller()
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  /**
   * Retrieves all individual Ed25519-signed QR electronic tickets for a booking (`FR-062`..`FR-067`, `FR-104`).
   */
  @Get('bookings/:bookingId/tickets')
  @ApiOperation({
    summary: 'Retrieve all individual signed QR electronic tickets for a booking',
  })
  @ApiOkResponse({ description: 'List of individual electronic tickets.' })
  async getBookingTickets(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ): Promise<{ bookingId: string; tickets: ElectronicTicketDto[] }> {
    return this.ticketsService.getBookingTickets(passenger.sub, bookingId);
  }

  /**
   * Retrieves a single electronic ticket by unique ticketId (`TKT-...`) or UUID (`FR-063`).
   */
  @Get('tickets/:ticketId')
  @ApiOperation({
    summary: 'Retrieve single electronic ticket by unique ticket identifier',
  })
  @ApiOkResponse({ description: 'Individual electronic ticket.' })
  async getSingleTicket(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('ticketId') ticketId: string,
  ): Promise<ElectronicTicketDto> {
    return this.ticketsService.getSingleTicket(passenger.sub, ticketId);
  }
}
