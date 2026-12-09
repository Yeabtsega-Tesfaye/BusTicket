import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import { BusesService } from './buses.service';
import {
  CreateBusDto,
  ListBusesQueryDto,
  SeatLayoutDto,
  UpdateBusDto,
  type BusDto,
  type SeatLayoutResponseDto,
} from './dto/buses.dto';

@ApiTags('5. Bus Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/buses')
export class BusesController {
  constructor(private readonly busesService: BusesService) {}

  /**
   * Registers a new bus under own operator with unique plate number (FR-019, BR-010).
   */
  @Post()
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Register a bus under own operator with unique plate number',
  })
  @ApiCreatedResponse({ description: 'Bus registered.' })
  async registerBus(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Body() dto: CreateBusDto,
    @Req() req: Request,
  ): Promise<BusDto> {
    return this.busesService.registerBus(operatorId, manager.sub, dto, req.ip);
  }

  /**
   * Lists and filters buses belonging to own operator (FR-022).
   */
  @Get()
  @ApiOperation({ summary: 'List and filter buses belonging to own operator' })
  @ApiOkResponse({ description: 'Paginated operator buses.' })
  async listOperatorBuses(
    @TenantOperatorId() operatorId: string,
    @Query() query: ListBusesQueryDto,
  ): Promise<{ data: BusDto[]; pagination: PaginationMeta }> {
    return this.busesService.listOperatorBuses(operatorId, query);
  }

  /**
   * Updates bus details or status; blocks deactivation if future booked trips exist (FR-020, FR-021).
   */
  @Patch(':busId')
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Update bus metadata or status',
  })
  @ApiOkResponse({ description: 'Bus updated.' })
  async updateBus(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('busId', new ParseUUIDPipe()) busId: string,
    @Body() dto: UpdateBusDto,
    @Req() req: Request,
  ): Promise<BusDto> {
    return this.busesService.updateBus(
      operatorId,
      manager.sub,
      busId,
      dto,
      req.ip,
    );
  }

  /**
   * Configures bus seating grid with unique labels; blocked during active booked trips (FR-040, FR-041).
   */
  @Put(':busId/seat-layout')
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Configure bus seating grid with unique seat labels',
  })
  @ApiOkResponse({ description: 'Seat layout saved.' })
  async configureSeatLayout(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('busId', new ParseUUIDPipe()) busId: string,
    @Body() dto: SeatLayoutDto,
    @Req() req: Request,
  ): Promise<SeatLayoutResponseDto> {
    return this.busesService.configureSeatLayout(
      operatorId,
      manager.sub,
      busId,
      dto,
      req.ip,
    );
  }

  /**
   * Retrieves configured seating layout for an operator bus (FR-040).
   */
  @Get(':busId/seat-layout')
  @ApiOperation({ summary: 'Retrieve configured seating layout for a bus' })
  @ApiOkResponse({ description: 'Bus seating layout.' })
  async getSeatLayout(
    @TenantOperatorId() operatorId: string,
    @Param('busId', new ParseUUIDPipe()) busId: string,
  ): Promise<SeatLayoutResponseDto> {
    return this.busesService.getSeatLayout(operatorId, busId);
  }
}
