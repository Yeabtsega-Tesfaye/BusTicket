import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
  TenantOperatorId,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  ListSyncConflictsQueryDto,
  ResolveConflictDto,
  type SyncConflictRecordDto,
} from './dto/verification.dto';
import { OfflineSyncService } from './offline-sync.service';

@ApiTags('18. Offline Synchronization')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_MANAGER')
@TenantScoped()
@Controller('operator/sync-conflicts')
export class OperatorConflictsController {
  constructor(private readonly offlineSyncService: OfflineSyncService) {}

  /**
   * Lists tenant-scoped offline synchronization conflicts (`FR-082`, `BR-005`).
   */
  @Get()
  @ApiOperation({
    summary: 'List DUPLICATE_CONFLICT and CANCELLED_CONFLICT records for own operator',
  })
  @ApiOkResponse({ description: 'Paginated sync conflict records.' })
  async listConflicts(
    @TenantOperatorId() operatorId: string,
    @Query() query: ListSyncConflictsQueryDto,
  ): Promise<{ data: SyncConflictRecordDto[]; pagination: PaginationMeta }> {
    return this.offlineSyncService.listSyncConflicts(operatorId, query);
  }

  /**
   * Resolves a sync conflict with mandatory outcome, justification note, and immutable audit log (`OD-008`, `SD-15`).
   */
  @Patch(':conflictId/resolve')
  @ApiOperation({
    summary: 'Close offline verification conflict with outcome, note, and audit log',
  })
  @ApiOkResponse({ description: 'Conflict resolved.' })
  async resolveConflict(
    @TenantOperatorId() operatorId: string,
    @CurrentUser() manager: AuthenticatedUser,
    @Param('conflictId', new ParseUUIDPipe()) conflictId: string,
    @Body() dto: ResolveConflictDto,
    @Req() req: Request,
  ): Promise<SyncConflictRecordDto> {
    return this.offlineSyncService.resolveConflict(
      operatorId,
      manager.sub,
      conflictId,
      dto,
      req.ip,
    );
  }
}
