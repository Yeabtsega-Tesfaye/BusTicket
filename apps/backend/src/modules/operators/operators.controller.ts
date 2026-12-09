import { Body, Controller, Get, Patch, Post, Req } from '@nestjs/common';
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
  Public,
  Roles,
  TenantOperatorId,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import {
  RegisterOperatorDto,
  UpdateOperatorProfileDto,
  type OperatorProfileDto,
} from './dto/operators.dto';
import { OperatorsService } from './operators.service';

@ApiTags('3. Operator Management')
@Controller('operators')
export class OperatorsPublicController {
  constructor(private readonly operatorsService: OperatorsService) {}

  /**
   * Submits a prospective bus operator onboarding application (FR-010, BR-004).
   */
  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Submit prospective bus operator registration request',
  })
  @ApiCreatedResponse({
    description: 'Operator application submitted in PENDING_APPROVAL state.',
  })
  async registerOperator(
    @Body() dto: RegisterOperatorDto,
    @Req() req: Request,
  ): Promise<OperatorProfileDto> {
    return this.operatorsService.registerOperator(dto, req.ip);
  }
}

@ApiTags('3. Operator Management')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/profile')
export class OperatorProfileController {
  constructor(private readonly operatorsService: OperatorsService) {}

  /**
   * Views own operator profile scoped strictly by verified JWT operatorId (FR-012, FR-014).
   */
  @Get()
  @ApiOperation({
    summary: 'View own operator profile scoped by JWT operatorId',
  })
  @ApiOkResponse({ description: 'Operator company profile.' })
  async getOwnProfile(
    @TenantOperatorId() operatorId: string,
  ): Promise<OperatorProfileDto> {
    return this.operatorsService.getOwnProfile(operatorId);
  }

  /**
   * Updates own operator contact metadata scoped strictly by verified JWT operatorId (FR-012, FR-014).
   */
  @Patch()
  @ApiOperation({
    summary: 'Update own operator contact details and metadata',
  })
  @ApiOkResponse({ description: 'Updated operator profile.' })
  async updateOwnProfile(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOperatorProfileDto,
    @Req() req: Request,
  ): Promise<OperatorProfileDto> {
    return this.operatorsService.updateOwnProfile(
      operatorId,
      user.sub,
      dto,
      req.ip,
    );
  }
}
