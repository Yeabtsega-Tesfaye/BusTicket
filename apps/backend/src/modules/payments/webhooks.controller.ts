import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../common/decorators/auth.decorators';
import type { ChapaWebhookAckDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('14. Payment Webhooks')
@Public()
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /**
   * Receives signed Chapa webhook callbacks, checks HMAC-SHA256 over rawBody (`BR-043`),
   * verifies S2S with Chapa, and settles idempotently (`FR-057`..`FR-062`, `NFR-012`).
   */
  @Post('chapa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Receive signed Chapa webhook, verify S2S, and confirm booking/tickets or flag reconciliation',
  })
  @ApiOkResponse({ description: 'Webhook acknowledged idempotently.' })
  async handleChapaWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-chapa-signature') xChapaSignature: string | string[] | undefined,
    @Headers('chapa-signature') chapaSignature: string | string[] | undefined,
    @Body() payload: unknown,
  ): Promise<ChapaWebhookAckDto> {
    return this.paymentsService.handleChapaWebhook(
      req.rawBody,
      xChapaSignature ?? chapaSignature,
      payload,
      req.ip,
    );
  }
}
