import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import {
  OfflineSyncBatchDto,
  type OfflineSyncBatchResponseDto,
  type OfflineTripPackageDto,
} from './dto/verification.dto';
import { OfflineSyncService } from './offline-sync.service';
import { VerificationService } from './verification.service';

@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_STAFF', 'OPERATOR_MANAGER')
@TenantScoped()
@Controller('offline')
export class OfflineController {
  constructor(
    private readonly verificationService: VerificationService,
    private readonly offlineSyncService: OfflineSyncService,
  ) {}

  /**
   * Downloads privacy-minimized boarding manifest + platform Ed25519 public key (`FR-074`, `NFR-004`, `NFR-033`).
   */
  @Get('trips/:tripId/package')
  @ApiTags('17. Offline Manifest Downloads')
  @ApiOperation({
    summary:
      'Download privacy-minimized assigned trip manifest and Ed25519 public key for offline PWA scanning',
  })
  @ApiOkResponse({ description: 'Offline verification package.' })
  async downloadOfflinePackage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Req() req: Request,
  ): Promise<OfflineTripPackageDto> {
    return this.verificationService.downloadOfflinePackage(
      user,
      tripId,
      req.ip,
    );
  }

  /**
   * Idempotently synchronizes PENDING_SYNC offline verification logs (`SD-14`, `NFR-012`, `NFR-031`).
   */
  @Post('sync-logs')
  @HttpCode(HttpStatus.OK)
  @ApiTags('18. Offline Synchronization')
  @ApiOperation({
    summary:
      'Idempotently upload offline verification logs and flag conflicts without silent overwrites',
  })
  @ApiOkResponse({ description: 'Batch synchronization summary.' })
  async uploadOfflineVerificationBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: OfflineSyncBatchDto,
    @Req() req: Request,
  ): Promise<OfflineSyncBatchResponseDto> {
    return this.offlineSyncService.uploadOfflineBatch(user, dto, req.ip);
  }
}
