import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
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
import {
  InitiatePaymentDto,
  type InitiatePaymentResponseDto,
  type PaymentStatusResponseDto,
} from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('13. Payments')
@ApiBearerAuth('BearerAuth')
@Roles('PASSENGER')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /**
   * Initializes a Chapa Sandbox checkout session while keeping payment credentials out of our backend (`FR-053`..`FR-056`).
   */
  @Post('initiate')
  @ApiOperation({
    summary:
      'Create PENDING payment record and initialize Chapa Sandbox checkout',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional UUID header guaranteeing safe retry replay.',
  })
  @ApiCreatedResponse({ description: 'Chapa checkout session created.' })
  async initiatePayment(
    @CurrentUser() passenger: AuthenticatedUser,
    @Body() dto: InitiatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | string[] | undefined,
    @Req() req: Request,
  ): Promise<InitiatePaymentResponseDto> {
    return this.paymentsService.initiatePayment(
      passenger.sub,
      dto,
      idempotencyKey,
      req.ip,
    );
  }

  /**
   * Polls authoritative backend payment and booking verification status (`FR-058`..`FR-061`, `SD-08`).
   */
  @Get(':txRef/status')
  @ApiOperation({
    summary: 'Poll authoritative backend payment verification status',
  })
  @ApiOkResponse({ description: 'Payment and booking verification status.' })
  async getPaymentStatus(
    @CurrentUser() passenger: AuthenticatedUser,
    @Param('txRef') txRef: string,
    @Req() req: Request,
  ): Promise<PaymentStatusResponseDto> {
    return this.paymentsService.getPaymentStatus(passenger.sub, txRef, req.ip);
  }
}
