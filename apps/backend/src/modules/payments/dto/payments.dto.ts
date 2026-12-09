import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUrl, IsUUID } from 'class-validator';
import type {
  BookingStatus,
  PaymentStatus,
} from '../../../database/database.types';

export class InitiatePaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  bookingId!: string;

  @ApiPropertyOptional({
    example: 'https://busticket.local/payments/callback',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  returnUrl?: string;
}

export interface InitiatePaymentResponseDto {
  paymentId: string;
  bookingId: string;
  txRef: string;
  amountEtb: number;
  currency: 'ETB';
  status: PaymentStatus;
  checkoutUrl: string;
}

export interface PaymentStatusResponseDto {
  paymentId: string;
  txRef: string;
  bookingId: string;
  paymentStatus: PaymentStatus;
  bookingStatus: BookingStatus;
  amountEtb: number;
  currency: 'ETB';
  verifiedAtUtc: string | null;
}

export interface ChapaWebhookAckDto {
  received: true;
  idempotent: boolean;
}
