import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  RequireApprovedOperator,
  Roles,
  TenantOperatorId,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  CancelTripDto,
  CreateTripDto,
  ListOperatorTripsQueryDto,
  UpdateTripDto,
  type TripManifestResponseDto,
  type TripSummaryDto,
} from './dto/trips.dto';
import { TripsService } from './trips.service';

@ApiTags('8. Trip Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/trips')
export class OperatorTripsController {
  constructor(private readonly tripsService: TripsService) {}

  /**
   * Schedules a new trip (DRAFT or immediately PUBLISHED) with bus schedule overlap checking (FR-030, BR-011).
   */
  @Post()
  @RequireApprovedOperator()
  @ApiOperation({ summary: 'Create trip (DRAFT or PUBLISHED)' })
  @ApiCreatedResponse({ description: 'Trip created.' })
  async createTrip(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Body() dto: CreateTripDto,
    @Req() req: Request,
  ): Promise<TripSummaryDto> {
    return this.tripsService.createTrip(
      operatorId,
      manager.sub,
      dto,
      req.ip,
    );
  }

  /**
   * Lists trips belonging exclusively to own operator (FR-031, BR-005).
   */
  @Get()
  @ApiOperation({ summary: 'List trips belonging to own operator' })
  @ApiOkResponse({ description: 'Paginated operator trips.' })
  async listTrips(
    @TenantOperatorId() operatorId: string,
    @Query() query: ListOperatorTripsQueryDto,
  ): Promise<{ data: TripSummaryDto[]; pagination: PaginationMeta }> {
    return this.tripsService.listOperatorTrips(operatorId, query);
  }

  /**
   * Publishes a DRAFT trip to make it publicly searchable (FR-032).
   */
  @Patch(':tripId/publish')
  @RequireApprovedOperator()
  @ApiOperation({ summary: 'Publish a DRAFT trip for public booking' })
  @ApiOkResponse({ description: 'Trip published.' })
  async publishTrip(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Req() req: Request,
  ): Promise<TripSummaryDto> {
    return this.tripsService.publishTrip(
      operatorId,
      manager.sub,
      tripId,
      req.ip,
    );
  }

  /**
   * Updates schedule, bus assignment (preserving held/booked seats), or base fare (FR-034..FR-036).
   */
  @Patch(':tripId')
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Reschedule trip, swap bus, or adjust base fare',
  })
  @ApiOkResponse({ description: 'Trip updated.' })
  async updateTrip(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Body() dto: UpdateTripDto,
    @Req() req: Request,
  ): Promise<TripSummaryDto> {
    return this.tripsService.updateTrip(
      operatorId,
      manager.sub,
      tripId,
      dto,
      req.ip,
    );
  }

  /**
   * Cancels trip atomically, releases holds, cancels active bookings/tickets, and queues 100% refunds (FR-037, BR-025).
   */
  @Post(':tripId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel trip and initiate 100% passenger refunds' })
  @ApiOkResponse({ description: 'Trip cancelled and refunds queued.' })
  async cancelTrip(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Body() dto: CancelTripDto,
    @Req() req: Request,
  ): Promise<TripSummaryDto> {
    return this.tripsService.cancelTrip(
      operatorId,
      manager.sub,
      tripId,
      dto,
      req.ip,
    );
  }

  /**
   * Returns passenger manifest and boarding ticket counts for own trip (FR-038, BR-008).
   */
  @Get(':tripId/manifest')
  @ApiOperation({ summary: 'View passenger manifest for own trip' })
  @ApiOkResponse({ description: 'Trip manifest.' })
  async getManifest(
    @TenantOperatorId() operatorId: string,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
  ): Promise<TripManifestResponseDto> {
    return this.tripsService.getTripManifest(operatorId, tripId);
  }
}
