import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { CreateStaffDto, UpdateStaffDto } from '../staff/dto/staff.dto';
import { AdminUsersService } from './admin-users.service';
import type { AdminUserAccountDto } from './dto/admin-governance.dto';

@ApiTags('22. Administration')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  /**
   * Lists System Administrator accounts (`FR-098`).
   */
  @Get()
  @ApiOperation({ summary: 'List System Administrator accounts (FR-098)' })
  @ApiOkResponse({ description: 'Administrator accounts.' })
  async listSystemAdmins(): Promise<{ data: AdminUserAccountDto[] }> {
    return this.adminUsersService.listSystemAdmins();
  }

  /**
   * Creates a new System Administrator account (`FR-098`, `FR-099`).
   */
  @Post()
  @ApiOperation({
    summary: 'Create new System Administrator account + audit log (FR-098, FR-099)',
  })
  @ApiCreatedResponse({ description: 'Admin account created.' })
  async createSystemAdmin(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: CreateStaffDto,
    @Req() req: Request,
  ): Promise<AdminUserAccountDto> {
    return this.adminUsersService.createSystemAdmin(admin.sub, dto, req.ip);
  }

  /**
   * Updates or deactivates a peer System Administrator (`FR-098`, `FR-099`).
   */
  @Patch(':adminId')
  @ApiOperation({
    summary:
      'Update or deactivate peer System Administrator (blocks self-deactivation of last active admin) (FR-098, FR-099)',
  })
  @ApiOkResponse({ description: 'Admin account updated.' })
  async updateSystemAdmin(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('adminId', new ParseUUIDPipe()) adminId: string,
    @Body() dto: UpdateStaffDto,
    @Req() req: Request,
  ): Promise<AdminUserAccountDto> {
    return this.adminUsersService.updateSystemAdmin(
      actor.sub,
      adminId,
      dto,
      req.ip,
    );
  }
}
