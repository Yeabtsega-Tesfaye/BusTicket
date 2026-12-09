import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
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
import { AdminPoliciesService } from './admin-policies.service';
import {
  UpdatePlatformPoliciesDto,
  type PlatformPoliciesDto,
} from './dto/admin-policies.dto';

@ApiTags('22. Administration')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/policies')
export class AdminPoliciesController {
  constructor(private readonly adminPoliciesService: AdminPoliciesService) {}

  /**
   * Returns current active platform policy parameters (`FR-097`).
   */
  @Get()
  @ApiOperation({ summary: 'View current platform policy parameters (FR-097)' })
  @ApiOkResponse({ description: 'Platform policies.' })
  async getPolicies(): Promise<PlatformPoliciesDto> {
    return this.adminPoliciesService.getPolicies();
  }

  /**
   * Updates configurable platform policy parameters with bounds checking and immutable audit log (`FR-097`, `FR-099`).
   */
  @Patch()
  @ApiOperation({
    summary:
      'Update configurable platform policy parameters + immutable audit log (FR-097, FR-099)',
  })
  @ApiOkResponse({ description: 'Policies updated.' })
  async updatePolicies(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: UpdatePlatformPoliciesDto,
    @Req() req: Request,
  ): Promise<PlatformPoliciesDto> {
    return this.adminPoliciesService.updatePolicies(admin.sub, dto, req.ip);
  }
}
