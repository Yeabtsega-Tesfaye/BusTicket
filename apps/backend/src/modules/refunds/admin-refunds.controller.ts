import {
  Body,
  Controller,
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
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { CompleteManualRefundDto } from './dto/refunds.dto';
import type { RefundRecordDto } from './utils/refund.mapper';
import { RefundsService } from './refunds.service';

@ApiTags('19. Cancellation and Refunds')
@ApiBearerAuth('BearerAuth')
@Roles('SYSTEM_ADMIN')
@Controller('admin/refunds')
export class AdminRefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  /**
   * Finalizes a PENDING or FAILED refund transaction after manual disbursement (`FR-085`, `FR-086`, `FR-096`).
   */
  @Post(':refundId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Finalize PENDING/reconciliation refund via gateway retry or manual disbursement ref + audit log (FR-085, FR-086, FR-096, FR-099)',
  })
  @ApiOkResponse({ description: 'Refund finalized and parent payment updated.' })
  async completeManualRefund(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('refundId', new ParseUUIDPipe()) refundId: string,
    @Body() dto: CompleteManualRefundDto,
    @Req() req: Request,
  ): Promise<RefundRecordDto> {
    return this.refundsService.completeManualRefund(
      admin.sub,
      refundId,
      dto,
      req.ip,
    );
  }
}
