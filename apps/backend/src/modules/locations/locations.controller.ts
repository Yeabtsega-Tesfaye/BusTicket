import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import {
  ListLocationsQueryDto,
  type LocationDto,
} from './dto/locations.dto';
import { LocationsService } from './locations.service';

@ApiTags('6. Location Management')
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  /**
   * Lists standardized active bilingual Ethiopian cities and terminals (FR-025, FR-107).
   */
  @Public()
  @Get()
  @ApiOperation({
    summary: 'List standardized active bilingual Ethiopian locations',
  })
  @ApiOkResponse({ description: 'Active locations.' })
  async listActiveLocations(
    @Query() query: ListLocationsQueryDto,
  ): Promise<{ data: LocationDto[] }> {
    return this.locationsService.listActiveLocations(query.search);
  }
}
