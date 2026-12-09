import { HttpStatus, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { DomainException } from '../../common/exceptions/domain.exception';
import { IdempotencyService } from '../../common/services/idempotency.service';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import { isPgUniqueViolation } from '../../common/utils/pg-errors.util';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationQueueService } from '../notifications/notification-queue.service';
import type {
  CancelBookingDto,
  CancelBookingResponseDto,
  CompleteManualRefundDto,
} from './dto/refunds.dto';
import { evaluateRefundTier } from './utils/refund-tier.util';
import { toRefundRecordDto, type RefundRecordDto } from './utils/refund.mapper';

const DEFAULT_CANCEL_REASON = 'Cancelled by passenger';

/**
 * Handles self-service full-booking cancellations (`SD-16`), tiered refunds (`OD-004`, `OD-005`),
 * ceiling enforcement (`BR-049`), and admin manual disbursement settlement (`FR-085`, `FR-086`).
 */
@Injectable()
export class RefundsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly idempotencyService: IdempotencyService,
    private readonly notificationQueueService: NotificationQueueService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Cancels an entire CONFIRMED booking, releases seats, invalidates ACTIVE tickets, and queues a tiered refund (`SD-16`).
   */
  async cancelPassengerBooking(
    passengerId: string,
    bookingId: string,
    dto: CancelBookingDto,
    idempotencyKeyHeader?: string | string[],
    ipAddress?: string | null,
  ): Promise<CancelBookingResponseDto> {
    const cleanReason =
      dto.reason && dto.reason.trim().length > 0
        ? dto.reason.trim()
        : DEFAULT_CANCEL_REASON;

    return this.idempotencyService.runIdempotent(
      {
        actorId: passengerId,
        idempotencyKeyHeader,
        method: 'POST',
        path: `/api/v1/bookings/${bookingId}/cancel`,
        payload: { bookingId, reason: cleanReason },
        successStatus: HttpStatus.OK,
      },
      async (trx) => {
        const booking = await trx
          .selectFrom('bookings')
          .selectAll()
          .where('id', '=', bookingId)
          .forUpdate()
          .executeTakeFirst();

        if (!booking) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'BOOKING_NOT_FOUND',
            'Booking not found.',
          );
        }

        if (booking.passenger_id !== passengerId) {
          throw new DomainException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'You do not have access to cancel this booking.',
          );
        }

        if (booking.status !== 'CONFIRMED') {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'BOOKING_NOT_CANCELLABLE',
            `Booking in status ${booking.status} cannot be cancelled.`,
          );
        }

        const trip = await trx
          .selectFrom('trips')
          .select(['id', 'operator_id', 'departure_time_utc', 'status'])
          .where('id', '=', booking.trip_id)
          .forUpdate()
          .executeTakeFirstOrThrow();

        const tickets = await trx
          .selectFrom('electronic_tickets')
          .select(['id', 'status'])
          .where('booking_id', '=', booking.id)
          .forUpdate()
          .execute();

        if (tickets.some((ticket) => ticket.status === 'USED')) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'TICKET_ALREADY_USED',
            'Cannot cancel a booking after boarding verification has already been completed.',
          );
        }

        const policy = await this.platformPolicyService.getPolicy(trx);
        const now = new Date();
        const payment = await trx
          .selectFrom('payment_transactions')
          .selectAll()
          .where('booking_id', '=', booking.id)
          .where('status', 'in', ['SUCCESSFUL', 'PARTIALLY_REFUNDED'])
          .orderBy('initiated_at_utc', 'desc')
          .forUpdate()
          .executeTakeFirst();

        let existingRefundedEtb = 0;
        if (payment) {
          const priorRefunds = await trx
            .selectFrom('refund_transactions')
            .select('amount_etb')
            .where('payment_id', '=', payment.id)
            .where('status', 'in', ['PENDING', 'COMPLETED'])
            .forUpdate()
            .execute();

          existingRefundedEtb = priorRefunds.reduce(
            (sum, row) => sum + Number(row.amount_etb),
            0,
          );
        }

        const paidAmountEtb = payment
          ? Number(payment.amount_etb)
          : Number(booking.total_amount_etb);
        const remainingRefundableEtb = Math.max(
          0,
          Number((paidAmountEtb - existingRefundedEtb).toFixed(2)),
        );

        const evaluation = evaluateRefundTier(
          trip.departure_time_utc,
          now,
          policy,
          remainingRefundableEtb,
        );

        if (!evaluation.allowed) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'CANCELLATION_WINDOW_EXPIRED',
            `Self-service cancellation is closed within ${policy.cancellationDeadlineHours} hours of scheduled departure.`,
          );
        }

        const allocations = await trx
          .selectFrom('booking_passengers')
          .select(['id', 'trip_seat_id'])
          .where('booking_id', '=', booking.id)
          .where('is_active_allocation', '=', true)
          .forUpdate()
          .execute();

        const allocatedSeatIds = allocations.map((row) => row.trip_seat_id);
        if (allocatedSeatIds.length > 0) {
          await trx
            .updateTable('trip_seat_inventory')
            .set({
              status: 'AVAILABLE',
              seat_hold_id: null,
              hold_expires_at_utc: null,
              version: sql`version + 1`,
              updated_at_utc: now,
            })
            .where('trip_id', '=', trip.id)
            .where('id', 'in', allocatedSeatIds)
            .where('status', 'in', ['BOOKED', 'HELD'])
            .execute();

          await trx
            .updateTable('booking_passengers')
            .set({ is_active_allocation: false })
            .where('booking_id', '=', booking.id)
            .where('is_active_allocation', '=', true)
            .execute();
        }

        await trx
          .updateTable('electronic_tickets')
          .set({
            status: 'CANCELLED',
            updated_at_utc: now,
          })
          .where('booking_id', '=', booking.id)
          .where('status', '=', 'ACTIVE')
          .execute();

        await trx
          .updateTable('bookings')
          .set({
            status: 'CANCELLED',
            cancellation_reason: cleanReason,
            cancelled_at_utc: now,
            updated_at_utc: now,
          })
          .where('id', '=', booking.id)
          .execute();

        let refundDto: RefundRecordDto | null = null;
        if (
          payment &&
          evaluation.refundPercent > 0 &&
          evaluation.refundAmountEtb > 0
        ) {
          const cappedRefundEtb = Math.min(
            remainingRefundableEtb,
            evaluation.refundAmountEtb,
          );
          if (cappedRefundEtb > 0) {
            const insertedRefund = await trx
              .insertInto('refund_transactions')
              .values({
                payment_id: payment.id,
                booking_id: booking.id,
                operator_id: payment.operator_id,
                amount_etb: cappedRefundEtb.toFixed(2),
                refund_percent: evaluation.refundPercent,
                reason: cleanReason,
                status: 'PENDING',
              })
              .returningAll()
              .executeTakeFirstOrThrow();

            refundDto = toRefundRecordDto(insertedRefund);
          }
        }

        await this.notificationQueueService.enqueueForUsers(trx, [
          {
            userId: booking.passenger_id,
            bookingId: booking.id,
            eventType: 'BOOKING_CANCELLED',
            titleEn: 'Booking Cancelled',
            titleAm: 'ቦታ ማስያዝዎ ተሰርዟል',
            bodyEn: refundDto
              ? `Booking ${booking.booking_reference} has been cancelled. A ${refundDto.refundPercentage}% refund (${refundDto.refundAmountEtb.toFixed(2)} ETB) is pending settlement.`
              : `Booking ${booking.booking_reference} has been cancelled.`,
            bodyAm: refundDto
              ? `ቦታ ማስያዝ ${booking.booking_reference} ተሰርዟል። የ${refundDto.refundPercentage}% ተመላሽ ገንዘብ (${refundDto.refundAmountEtb.toFixed(2)} ብር) በሂደት ላይ ነው።`
              : `ቦታ ማስያዝ ${booking.booking_reference} ተሰርዟል።`,
          },
        ]);

        await this.auditLogService.record(
          {
            actorId: passengerId,
            actorRole: 'PASSENGER',
            operatorId: booking.operator_id,
            actionType: 'BOOKING_CANCELLED',
            targetEntityType: 'Booking',
            targetEntityId: booking.id,
            ipAddress,
            metadata: {
              bookingReference: booking.booking_reference,
              refundPercent: evaluation.refundPercent,
              refundAmountEtb: refundDto?.refundAmountEtb ?? 0,
              reason: cleanReason,
            },
          },
          trx,
        );

        return {
          bookingId: booking.id,
          bookingStatus: 'CANCELLED',
          refund: refundDto,
        };
      },
    );
  }

  /**
   * Lists all refund transactions linked to a booking for its owning passenger or System Admin (`FR-085`, `FR-086`).
   */
  async getBookingRefunds(
    actor: AuthenticatedUser,
    bookingId: string,
  ): Promise<{ data: RefundRecordDto[] }> {
    const booking = await this.databaseService.db
      .selectFrom('bookings')
      .select(['id', 'passenger_id'])
      .where('id', '=', bookingId)
      .executeTakeFirst();

    if (!booking) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Booking not found.',
      );
    }

    if (actor.role === 'PASSENGER' && booking.passenger_id !== actor.sub) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have access to refunds for this booking.',
      );
    }

    const rows = await this.databaseService.db
      .selectFrom('refund_transactions')
      .selectAll()
      .where('booking_id', '=', bookingId)
      .orderBy('created_at_utc', 'desc')
      .execute();

    return {
      data: rows.map(toRefundRecordDto),
    };
  }

  /**
   * Completes a PENDING or FAILED refund manually (`FR-085`, `FR-086`, `BR-049`), updating `refund_transactions`
   * BEFORE `payment_transactions.status` so `trg_enforce_refund_ceiling` validates against the pre-REFUNDED state.
   */
  async completeManualRefund(
    adminId: string,
    refundId: string,
    dto: CompleteManualRefundDto,
    ipAddress?: string | null,
  ): Promise<RefundRecordDto> {
    const cleanRef = dto.disbursementReference.trim();
    if (cleanRef.length < 3) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'disbursementReference must contain at least 3 non-whitespace characters.',
      );
    }
    const cleanNote =
      dto.note && dto.note.trim().length > 0 ? dto.note.trim() : null;

    try {
      return await this.databaseService.withTransaction(async (trx) => {
        const refund = await trx
          .selectFrom('refund_transactions')
          .selectAll()
          .where('id', '=', refundId)
          .forUpdate()
          .executeTakeFirst();

        if (!refund) {
          throw new DomainException(
            HttpStatus.NOT_FOUND,
            'REFUND_NOT_FOUND',
            'Refund transaction not found.',
          );
        }

        if (refund.status === 'COMPLETED') {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'REFUND_ALREADY_COMPLETED',
            'This refund transaction has already been completed.',
          );
        }

        const payment = await trx
          .selectFrom('payment_transactions')
          .selectAll()
          .where('id', '=', refund.payment_id)
          .forUpdate()
          .executeTakeFirstOrThrow();

        if (
          payment.status !== 'SUCCESSFUL' &&
          payment.status !== 'RECONCILIATION_REQUIRED' &&
          payment.status !== 'PARTIALLY_REFUNDED'
        ) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'PAYMENT_NOT_REFUNDABLE',
            `Cannot settle refund for payment in status ${payment.status}.`,
          );
        }

        const booking = await trx
          .selectFrom('bookings')
          .select(['id', 'passenger_id', 'booking_reference'])
          .where('id', '=', refund.booking_id)
          .executeTakeFirstOrThrow();

        const now = new Date();
        // MUST execute BEFORE updating payment_transactions.status to REFUNDED (`trg_enforce_refund_ceiling`).
        const completedRefund = await trx
          .updateTable('refund_transactions')
          .set({
            status: 'COMPLETED',
            gateway_refund_ref: cleanRef,
            admin_note: cleanNote,
            processed_by_admin_id: adminId,
            completed_at_utc: now,
            updated_at_utc: now,
          })
          .where('id', '=', refund.id)
          .returningAll()
          .executeTakeFirstOrThrow();

        const sumRow = await trx
          .selectFrom('refund_transactions')
          .select((eb) =>
            eb.fn.coalesce(eb.fn.sum<string>('amount_etb'), sql`'0'`).as('total'),
          )
          .where('payment_id', '=', payment.id)
          .where('status', '=', 'COMPLETED')
          .executeTakeFirstOrThrow();

        const totalCompleted = Number(sumRow.total);
        const paidAmount = Number(payment.amount_etb);
        const nextPaymentStatus =
          totalCompleted >= paidAmount - 0.009
            ? 'REFUNDED'
            : 'PARTIALLY_REFUNDED';

        await trx
          .updateTable('payment_transactions')
          .set({
            status: nextPaymentStatus,
            updated_at_utc: now,
          })
          .where('id', '=', payment.id)
          .execute();

        await this.notificationQueueService.enqueueForUsers(trx, [
          {
            userId: booking.passenger_id,
            bookingId: booking.id,
            eventType: 'REFUND_COMPLETED',
            titleEn: 'Refund Disbursed',
            titleAm: 'ተመላሽ ገንዘብ ተከፍሏል',
            bodyEn: `Your refund of ${Number(completedRefund.amount_etb).toFixed(2)} ETB for booking ${booking.booking_reference} has been completed (Ref: ${cleanRef}).`,
            bodyAm: `ለቦታ ማስያዝ ${booking.booking_reference} የ${Number(completedRefund.amount_etb).toFixed(2)} ብር ተመላሽ ገንዘብ ተከፍሏል (ማጣቀሻ: ${cleanRef})።`,
          },
        ]);

        await this.auditLogService.record(
          {
            actorId: adminId,
            actorRole: 'SYSTEM_ADMIN',
            operatorId: completedRefund.operator_id,
            actionType: 'REFUND_COMPLETED',
            targetEntityType: 'RefundTransaction',
            targetEntityId: completedRefund.id,
            ipAddress,
            metadata: {
              paymentId: payment.id,
              bookingId: booking.id,
              refundAmountEtb: Number(completedRefund.amount_etb),
              disbursementReference: cleanRef,
              resultingPaymentStatus: nextPaymentStatus,
            },
          },
          trx,
        );

        return toRefundRecordDto(completedRefund);
      });
    } catch (error) {
      if (isPgUniqueViolation(error, 'refund_transactions_gateway_refund_ref_key')) {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'DUPLICATE_REFUND_REFERENCE',
          'A refund with this disbursementReference has already been recorded.',
        );
      }
      throw error;
    }
  }
}
