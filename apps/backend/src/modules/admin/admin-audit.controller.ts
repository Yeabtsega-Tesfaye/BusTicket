import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import { AdminAuditService } from './admin-audit.service';
import {
  ListAuditLogsQueryDto,
  type AuditLogEntryDto,
} from './dto/admin-audit.dto';

/**
 * Exposes strictly read-only access to append-only `audit_logs` (`FR-102`).
 * Zero create/update/delete routes exist on this controller.
 */
@ApiTags('23. Audit Logs')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/audit-logs')
export class AdminAuditController {
  constructor(private readonly adminAuditService: AdminAuditService) {}

  /**
   * Searches and filters append-only immutable audit logs (`FR-099`..`FR-102`).
   */
  @Get()
  @ApiOperation({
    summary:
      'Search and filter append-only immutable audit logs; no edit/delete routes exist (FR-099..FR-102)',
  })
  @ApiOkResponse({ description: 'Paginated immutable audit logs.' })
  async listAuditLogs(
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<{ data: AuditLogEntryDto[]; pagination: PaginationMeta }> {
    return this.adminAuditService.listAuditLogs(query);
  }
}
