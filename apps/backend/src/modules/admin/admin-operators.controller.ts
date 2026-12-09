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
import type { OperatorProfileDto } from '../operators/dto/operators.dto';
import { AdminOperatorsService } from './admin-operators.service';
import {
  ListAdminOperatorsQueryDto,
  OperatorReviewDto,
  UpdateOperatorStatusDto,
} from './dto/admin-operators.dto';

@ApiTags('22. Administration')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/operators')
export class AdminOperatorsController {
  constructor(private readonly adminOperatorsService: AdminOperatorsService) {}

  /**
   * Lists and filters all bus operators by lifecycle status (FR-011, FR-013).
   */
  @Get()
  @ApiOperation({ summary: 'List and filter all bus operators by status' })
  @ApiOkResponse({ description: 'Paginated operators.' })
  async listOperators(
    @Query() query: ListAdminOperatorsQueryDto,
  ): Promise<{ data: OperatorProfileDto[]; pagination: PaginationMeta }> {
    return this.adminOperatorsService.listOperators(query);
  }

  /**
   * Approves or rejects a pending bus operator registration (FR-011, FR-099).
   */
  @Post(':operatorId/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve or reject pending bus operator application',
  })
  @ApiOkResponse({ description: 'Operator review applied.' })
  async reviewOperator(
    @Param('operatorId', new ParseUUIDPipe()) operatorId: string,
    @Body() dto: OperatorReviewDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OperatorProfileDto> {
    return this.adminOperatorsService.reviewOperator(
      operatorId,
      dto,
      admin.sub,
      req.ip,
    );
  }

  /**
   * Suspends or reactivates an approved bus operator (FR-013, BR-008).
   */
  @Patch(':operatorId/status')
  @ApiOperation({ summary: 'Suspend or reactivate an approved bus operator' })
  @ApiOkResponse({ description: 'Operator status updated.' })
  async updateOperatorStatus(
    @Param('operatorId', new ParseUUIDPipe()) operatorId: string,
    @Body() dto: UpdateOperatorStatusDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OperatorProfileDto> {
    return this.adminOperatorsService.updateOperatorStatus(
      operatorId,
      dto,
      admin.sub,
      req.ip,
    );
  }
}
