import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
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
import { CreateBookingDto, type BookingDetailDto } from './dto/bookings.dto';
import { BookingsService } from './bookings.service';

@ApiTags('12. Multi-Passenger Bookings')
@ApiBearerAuth('BearerAuth')
@Roles('PASSENGER')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  /**
   * Creates a PENDING_PAYMENT parent booking coupled 1-to-1 with an active seat hold (`FR-049`..`FR-051`).
   */
  @Post()
  @ApiOperation({
    summary: 'Submit 1-to-1 traveler details and create PENDING_PAYMENT booking',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional UUID header guaranteeing safe retry replay.',
  })
  @ApiCreatedResponse({ description: 'Parent booking created in PENDING_PAYMENT state.' })
  async createBooking(
    @CurrentUser() passenger: AuthenticatedUser,
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey: string | string[] | undefined,
    @Req() req: Request,
  ): Promise<BookingDetailDto> {
    return this.bookingsService.createBooking(
      passenger.sub,
      dto,
      idempotencyKey,
      req.ip,
    );
  }

  /**
   * Retrieves full multi-passenger booking details owned by the authenticated passenger (`FR-052`).
   */
  @Get(':bookingId')
  @ApiOperation({
    summary: 'Retrieve booking details with decoupled booking & payment status',
  })
  @ApiOkResponse({ description: 'Booking details.' })
  async getBookingDetails(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ): Promise<BookingDetailDto> {
    return this.bookingsService.getBookingDetails(passenger.sub, bookingId);
  }
}
