import type { Selectable } from 'kysely';
import type {
  RefundStatus,
  RefundTransactionsTable,
} from '../../../database/database.types';

export interface RefundRecordDto {
  id: string;
  paymentId: string;
  bookingId: string;
  refundAmountEtb: number;
  refundPercentage: number;
  reason: string;
  status: RefundStatus;
  providerReference: string | null;
  createdAtUtc: string;
  completedAtUtc: string | null;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Maps a `refund_transactions` database row to the OpenAPI `RefundRecord` shape.
 */
export function toRefundRecordDto(
  row: Selectable<RefundTransactionsTable>,
): RefundRecordDto {
  return {
    id: row.id,
    paymentId: row.payment_id,
    bookingId: row.booking_id,
    refundAmountEtb: Number(row.amount_etb),
    refundPercentage: row.refund_percent,
    reason: row.reason,
    status: row.status,
    providerReference: row.gateway_refund_ref,
    createdAtUtc: toIsoString(row.created_at_utc),
    completedAtUtc: row.completed_at_utc
      ? toIsoString(row.completed_at_utc)
      : null,
  };
}
