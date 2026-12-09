import { Body, Controller, Get, Patch, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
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
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import { BookingsService } from '../bookings/bookings.service';
import {
  ListMyBookingsQueryDto,
  type BookingDetailDto,
} from '../bookings/dto/bookings.dto';
import {
  UpdatePassengerProfileDto,
  type PassengerProfileDto,
} from './dto/passengers.dto';
import { PassengersService } from './passengers.service';

@ApiTags('2. Passenger Profiles')
@ApiBearerAuth('BearerAuth')
@Roles('PASSENGER')
@Controller('passengers/me')
export class PassengersController {
  constructor(
    private readonly passengersService: PassengersService,
    private readonly bookingsService: BookingsService,
  ) {}

  /**
   * Retrieves the authenticated passenger profile and EN/AM preference (`FR-007`, `FR-106`).
   */
  @Get()
  @ApiOperation({
    summary: 'Retrieve authenticated passenger profile and preferences',
  })
  @ApiOkResponse({ description: 'Passenger profile.' })
  async getMyProfile(
    @CurrentUser() passenger: AuthenticatedUser,
  ): Promise<PassengerProfileDto> {
    return this.passengersService.getMyProfile(passenger.sub);
  }

  /**
   * Updates passenger profile, EN/AM language preference, notification settings, or FCM token (`FR-007`, `FR-088`).
   */
  @Patch()
  @ApiOperation({
    summary: 'Update passenger profile, language (en/am), notifications, or FCM token',
  })
  @ApiOkResponse({ description: 'Updated passenger profile.' })
  async updateMyProfile(
    @CurrentUser() passenger: AuthenticatedUser,
    @Body() dto: UpdatePassengerProfileDto,
    @Req() req: Request,
  ): Promise<PassengerProfileDto> {
    return this.passengersService.updateMyProfile(passenger.sub, dto, req.ip);
  }

  /**
   * Lists the authenticated passenger booking history with optional status filter (`FR-008`, `FR-052`).
   */
  @Get('bookings')
  @ApiOperation({
    summary: 'List authenticated passenger booking history',
  })
  @ApiOkResponse({ description: 'Paginated booking history.' })
  async listMyBookings(
    @CurrentUser() passenger: AuthenticatedUser,
    @Query() query: ListMyBookingsQueryDto,
  ): Promise<{ data: BookingDetailDto[]; pagination: PaginationMeta }> {
    return this.bookingsService.listPassengerBookings(passenger.sub, query);
  }
}
