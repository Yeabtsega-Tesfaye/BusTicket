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
  RequireApprovedOperator,
  Roles,
  TenantOperatorId,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  CreateDirectRouteDto,
  ListRoutesQueryDto,
  UpdateDirectRouteDto,
  type DirectRouteDto,
} from './dto/routes.dto';
import { RoutesService } from './routes.service';

@ApiTags('7. Route Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/routes')
export class RoutesController {
  constructor(private readonly routesService: RoutesService) {}

  /**
   * Creates a direct origin-to-destination route without intermediate stops (FR-026, FR-027).
   */
  @Post()
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Create direct origin-to-destination route (no intermediate stops)',
  })
  @ApiCreatedResponse({ description: 'Direct route created.' })
  async createRoute(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Body() dto: CreateDirectRouteDto,
    @Req() req: Request,
  ): Promise<DirectRouteDto> {
    return this.routesService.createDirectRoute(
      operatorId,
      manager.sub,
      dto,
      req.ip,
    );
  }

  /**
   * Lists direct routes belonging exclusively to own operator (FR-028).
   */
  @Get()
  @ApiOperation({ summary: 'List direct routes belonging to own operator' })
  @ApiOkResponse({ description: 'Paginated direct routes.' })
  async listRoutes(
    @TenantOperatorId() operatorId: string,
    @Query() query: ListRoutesQueryDto,
  ): Promise<{ data: DirectRouteDto[]; pagination: PaginationMeta }> {
    return this.routesService.listOperatorRoutes(operatorId, query);
  }

  /**
   * Updates non-breaking route metadata or deactivates route if no active booked trips exist (FR-028, FR-029).
   */
  @Patch(':routeId')
  @RequireApprovedOperator()
  @ApiOperation({
    summary: 'Update metadata or deactivate direct route',
  })
  @ApiOkResponse({ description: 'Direct route updated.' })
  async updateRoute(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('routeId', new ParseUUIDPipe()) routeId: string,
    @Body() dto: UpdateDirectRouteDto,
    @Req() req: Request,
  ): Promise<DirectRouteDto> {
    return this.routesService.updateDirectRoute(
      operatorId,
      manager.sub,
      routeId,
      dto,
      req.ip,
    );
  }
}
