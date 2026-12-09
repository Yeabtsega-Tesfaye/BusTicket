import {
  Body,
  Controller,
  Get,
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
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import {
  CreateLocationDto,
  ListAdminLocationsQueryDto,
  UpdateLocationDto,
  type LocationDto,
} from './dto/locations.dto';
import { LocationsService } from './locations.service';

@ApiTags('6. Location Management')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/locations')
export class AdminLocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  /**
   * Lists all standardized locations including inactive ones for admin moderation (FR-023, FR-024).
   */
  @Get()
  @ApiOperation({
    summary: 'List all standardized bilingual Ethiopian locations including inactive ones',
  })
  @ApiOkResponse({ description: 'Standardized locations.' })
  async listAllLocations(
    @Query() query: ListAdminLocationsQueryDto,
  ): Promise<{ data: LocationDto[] }> {
    return this.locationsService.listAllLocations(query);
  }

  /**
   * Admin creates a standardized bilingual Ethiopian city/terminal (FR-023, FR-107).
   */
  @Post()
  @ApiOperation({
    summary: 'Admin creates standardized bilingual Ethiopian city/terminal',
  })
  @ApiCreatedResponse({ description: 'Location created.' })
  async createLocation(
    @Body() dto: CreateLocationDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<LocationDto> {
    return this.locationsService.createLocation(dto, admin.sub, req.ip);
  }

  /**
   * Admin updates or soft-deactivates a standardized location (FR-023, FR-024).
   */
  @Patch(':locationId')
  @ApiOperation({
    summary: 'Admin updates or deactivates a standardized location',
  })
  @ApiOkResponse({ description: 'Location updated.' })
  async updateLocation(
    @Param('locationId', new ParseUUIDPipe()) locationId: string,
    @Body() dto: UpdateLocationDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<LocationDto> {
    return this.locationsService.updateLocation(
      locationId,
      dto,
      admin.sub,
      req.ip,
    );
  }
}
