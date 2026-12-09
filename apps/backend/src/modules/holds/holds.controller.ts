import {
  Body,
  Controller,
  Delete,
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
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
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
import { CreateSeatHoldDto, type SeatHoldResponseDto } from './dto/holds.dto';
import { HoldsService } from './holds.service';

@ApiTags('11. Temporary Seat Holds')
@ApiBearerAuth('BearerAuth')
@Roles('PASSENGER')
@Controller()
export class HoldsController {
  constructor(private readonly holdsService: HoldsService) {}

  /**
   * Atomically locks 1–5 AVAILABLE seats on a published trip for 10 minutes (`FR-044`..`FR-046`, `NFR-027`).
   */
  @Post('trips/:tripId/holds')
  @ApiOperation({
    summary: 'Atomically hold 1-5 available seats for 10 minutes',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional UUID header guaranteeing safe retry replay.',
  })
  @ApiCreatedResponse({ description: 'Seats atomically held for 10 minutes.' })
  async createSeatHold(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Body() dto: CreateSeatHoldDto,
    @Headers('idempotency-key') idempotencyKey: string | string[] | undefined,
    @Req() req: Request,
  ): Promise<SeatHoldResponseDto> {
    return this.holdsService.createSeatHold(
      passenger.sub,
      tripId,
      dto,
      idempotencyKey,
      req.ip,
    );
  }

  /**
   * Returns current seat hold countdown and status for the owning passenger (`FR-046`, `FR-047`).
   */
  @Get('holds/:holdId')
  @ApiOperation({ summary: 'Check active seat hold countdown and status' })
  @ApiOkResponse({ description: 'Current hold state.' })
  async getSeatHold(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('holdId', new ParseUUIDPipe()) holdId: string,
  ): Promise<SeatHoldResponseDto> {
    return this.holdsService.getSeatHold(passenger.sub, holdId);
  }

  /**
   * Manually abandons an unpaid active hold and returns seats to AVAILABLE (`FR-048`, `SM-01`).
   */
  @Delete('holds/:holdId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Manually release an unpaid seat hold back to AVAILABLE',
  })
  @ApiNoContentResponse({ description: 'Seat hold released.' })
  async releaseSeatHold(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('holdId', new ParseUUIDPipe()) holdId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.holdsService.releaseSeatHold(passenger.sub, holdId, req.ip);
  }
}
