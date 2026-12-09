import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import {
  CancelBookingDto,
  type CancelBookingResponseDto,
} from './dto/refunds.dto';
import type { RefundRecordDto } from './utils/refund.mapper';
import { RefundsService } from './refunds.service';

@ApiTags('19. Cancellation and Refunds')
@ApiBearerAuth('BearerAuth')
@Controller('bookings')
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  /**
   * Cancels an entire CONFIRMED passenger booking >= 24h before departure and queues tiered refund (`SD-16`).
   */
  @Roles('PASSENGER')
  @Post(':bookingId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Full-booking cancellation before 24h deadline, invalidate tickets, release seats, initiate tiered refund (FR-083..FR-086)',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional UUID header guaranteeing safe retry replay.',
  })
  @ApiOkResponse({ description: 'Booking cancelled and refund initiated.' })
  async cancelPassengerBooking(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() dto: CancelBookingDto,
    @Headers('idempotency-key') idempotencyKey: string | string[] | undefined,
    @Req() req: Request,
  ): Promise<CancelBookingResponseDto> {
    return this.refundsService.cancelPassengerBooking(
      passenger.sub,
      bookingId,
      dto ?? {},
      idempotencyKey,
      req.ip,
    );
  }

  /**
   * Retrieves refund records associated with a cancelled or reconciled booking (`FR-085`, `FR-086`).
   */
  @Roles('PASSENGER', 'SYSTEM_ADMIN')
  @Get(':bookingId/refunds')
  @ApiOperation({
    summary:
      'Retrieve refund records associated with a cancelled or reconciled booking (FR-085, FR-086)',
  })
  @ApiOkResponse({ description: 'Refund records.' })
  async getBookingRefunds(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ): Promise<{ data: RefundRecordDto[] }> {
    return this.refundsService.getBookingRefunds(actor, bookingId);
  }
}
