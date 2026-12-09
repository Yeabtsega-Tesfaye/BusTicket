import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  SearchTripsQueryDto,
  type TripSeatAvailabilityResponseDto,
  type TripSummaryDto,
} from './dto/trips.dto';
import { TripSearchService } from './trip-search.service';
import { TripSeatsService } from './trip-seats.service';

@Public()
@Controller('trips')
export class PublicTripsController {
  constructor(
    private readonly tripSearchService: TripSearchService,
    private readonly tripSeatsService: TripSeatsService,
  ) {}

  /**
   * Public search for bookable direct trips on an EAT travel date (`FR-043`..`FR-046`).
   */
  @Get('search')
  @ApiTags('9. Trip Search')
  @ApiOperation({
    summary: 'Search available direct trips by origin, destination, and EAT date',
  })
  @ApiOkResponse({ description: 'Paginated direct trip search results.' })
  async searchTrips(
    @Query() query: SearchTripsQueryDto,
  ): Promise<{ data: TripSummaryDto[]; pagination: PaginationMeta }> {
    return this.tripSearchService.searchTrips(query);
  }

  /**
   * Returns live 2D seat layout with EN/AM TalkBack accessibility labels (`FR-047`, `FR-103`).
   */
  @Get(':tripId/seats')
  @ApiTags('10. Seat Availability')
  @ApiOperation({
    summary: 'Get real-time seat availability map with EN/AM TalkBack labels',
  })
  @ApiOkResponse({ description: 'Live 2D seat layout and seat states.' })
  async getTripSeats(
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
  ): Promise<TripSeatAvailabilityResponseDto> {
    return this.tripSeatsService.getTripSeats(tripId);
  }
}
