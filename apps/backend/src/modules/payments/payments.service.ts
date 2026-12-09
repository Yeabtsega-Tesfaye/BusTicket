import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { DomainException } from '../../common/exceptions/domain.exception';
import {
  hashIdempotentRequest,
  normalizeIdempotencyKeyHeader,
} from '../../common/services/idempotency.service';
import { PlatformPolicyService } from '../../common/services/platform-policy.service';
import { formatEatIso } from '../../common/utils/eat-time.util';
import { DatabaseService } from '../../database/database.service';
import type { Database, SeatStatus } from '../../database/database.types';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationQueueService } from '../notifications/notification-queue.service';
import { TicketsService } from '../tickets/tickets.service';
import {
  ChapaClientService,
  type ChapaVerifiedTransaction,
} from './chapa-client.service';
import type {
  ChapaWebhookAckDto,
  InitiatePaymentDto,
  InitiatePaymentResponseDto,
  PaymentStatusResponseDto,
} from './dto/payments.dto';

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? 'Passenger';
  const lastName = parts.slice(1).join(' ') || 'Traveler';
  return { firstName, lastName };
}

/**
 * Orchestrates Chapa Sandbox payment initialization, constant-time HMAC webhook validation,
 * lock-free S2S transaction verification, atomic booking/ticket confirmation, and late-payment
 * `RECONCILIATION_REQUIRED` handling (`FR-053`..`FR-062`, `BR-033`, `BR-042`..`BR-048`).
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly chapaClientService: ChapaClientService,
    private readonly ticketsService: TicketsService,
    private readonly notificationQueueService: NotificationQueueService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Persists a `PENDING` payment record prior to calling Chapa (outside DB locks),
   * marks it `FAILED` on gateway error leaving active holds intact (`SD-07`, `SD-10`),
   * and supports `Idempotency-Key` replay (`NFR-012`).
   */
  async initiatePayment(
    passengerId: string,
    dto: InitiatePaymentDto,
    idempotencyKeyHeader?: string | string[],
    ipAddress?: string | null,
  ): Promise<InitiatePaymentResponseDto> {
    const normalizedKey = normalizeIdempotencyKeyHeader(idempotencyKeyHeader);
    const requestPath = '/api/v1/payments/initiate';
    const requestHash = normalizedKey
      ? hashIdempotentRequest('POST', requestPath, dto)
      : null;

    if (normalizedKey) {
      const cached = await this.databaseService.db
        .selectFrom('idempotency_keys')
        .select(['request_hash', 'response_body', 'expires_at_utc'])
        .where('actor_id', '=', passengerId)
        .where('idempotency_key', '=', normalizedKey)
        .where('request_method', '=', 'POST')
        .where('request_path', '=', requestPath)
        .executeTakeFirst();

      if (cached && cached.expires_at_utc > new Date()) {
        if (cached.request_hash !== requestHash) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'IDEMPOTENCY_KEY_CONFLICT',
            'Idempotency-Key was already used with a different request payload.',
          );
        }
        return cached.response_body as unknown as InitiatePaymentResponseDto;
      }
    }

    // Step 1 (Short ACID TX): validate booking/hold/cutoff and insert PENDING payment BEFORE outbound HTTP.
    const prepared = await this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      const booking = await trx
        .selectFrom('bookings')
        .selectAll()
        .where('id', '=', dto.bookingId)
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
          'You do not have access to this booking.',
        );
      }

      if (booking.status === 'EXPIRED') {
        throw new DomainException(
          HttpStatus.GONE,
          'HOLD_EXPIRED',
          'The seat hold for this booking has expired.',
        );
      }

      if (booking.status !== 'PENDING_PAYMENT') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'BOOKING_NOT_PAYABLE',
          `Booking in status ${booking.status} cannot accept payment.`,
        );
      }

      const hold = booking.seat_hold_id
        ? await trx
            .selectFrom('seat_holds')
            .select(['id', 'status', 'expires_at_utc'])
            .where('id', '=', booking.seat_hold_id)
            .forUpdate()
            .executeTakeFirst()
        : undefined;

      if (
        !hold ||
        hold.status !== 'ACTIVE' ||
        hold.expires_at_utc.getTime() <= now.getTime()
      ) {
        throw new DomainException(
          HttpStatus.GONE,
          'HOLD_EXPIRED',
          'The seat hold for this booking has expired or been released.',
        );
      }

      const [trip, passenger, policy] = await Promise.all([
        trx
          .selectFrom('trips as t')
          .innerJoin('operators as op', 'op.id', 't.operator_id')
          .innerJoin('direct_routes as dr', 'dr.id', 't.route_id')
          .innerJoin('buses as b', 'b.id', 't.bus_id')
          .select([
            't.status',
            't.departure_time_utc',
            'op.status as operator_status',
            'dr.is_active as route_is_active',
            'b.status as bus_status',
          ])
          .where('t.id', '=', booking.trip_id)
          .forShare()
          .executeTakeFirst(),
        trx
          .selectFrom('users')
          .select(['full_name', 'email', 'phone_number'])
          .where('id', '=', passengerId)
          .executeTakeFirstOrThrow(),
        this.platformPolicyService.getPolicy(trx),
      ]);

      const cutoffMs = policy.bookingCutoffMinutes * 60_000;
      const isBookable =
        trip !== undefined &&
        trip.status === 'PUBLISHED' &&
        trip.operator_status === 'APPROVED' &&
        trip.route_is_active &&
        trip.bus_status === 'ACTIVE' &&
        trip.departure_time_utc.getTime() > now.getTime() + cutoffMs;

      if (!isBookable) {
        throw new DomainException(
          HttpStatus.GONE,
          'TRIP_NOT_BOOKABLE',
          'This trip is no longer open for payment.',
        );
      }

      const txRef = await this.allocateUniqueTxRef(trx);
      const amountEtb = Number(booking.total_amount_etb);

      const insertedPayment = await trx
        .insertInto('payment_transactions')
        .values({
          booking_id: booking.id,
          trip_id: booking.trip_id,
          operator_id: booking.operator_id,
          merchant_tx_ref: txRef,
          provider: 'CHAPA',
          amount_etb: amountEtb.toFixed(2),
          currency: 'ETB',
          status: 'PENDING',
          initiated_at_utc: now,
          updated_at_utc: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow();

      return {
        paymentId: insertedPayment.id,
        bookingId: booking.id,
        operatorId: booking.operator_id,
        txRef,
        amountEtb,
        passenger,
      };
    });

    // Step 2 (External Chapa HTTP outside DB locks)
    const { firstName, lastName } = splitFullName(prepared.passenger.full_name);
    let checkoutUrl: string;
    try {
      const initialized = await this.chapaClientService.initializeTransaction({
        txRef: prepared.txRef,
        amountEtb: prepared.amountEtb,
        email: prepared.passenger.email ?? 'passenger@busticket.local',
        firstName,
        lastName,
        phoneNumber: prepared.passenger.phone_number,
        returnUrl:
          dto.returnUrl ?? 'https://busticket.local/payments/complete',
        callbackUrl: 'https://busticket.local/api/v1/webhooks/chapa',
      });
      checkoutUrl = initialized.checkoutUrl;
    } catch (error) {
      const failNow = new Date();
      const failureReason =
        error instanceof Error ? error.message.slice(0, 300) : 'Gateway error';

      await this.databaseService.withTransaction(async (trx) => {
        await trx
          .updateTable('payment_transactions')
          .set({
            status: 'FAILED',
            failure_reason: failureReason,
            updated_at_utc: failNow,
          })
          .where('id', '=', prepared.paymentId)
          .where('status', '=', 'PENDING')
          .execute();

        await this.auditLogService.record(
          {
            actorId: passengerId,
            actorRole: 'PASSENGER',
            operatorId: prepared.operatorId,
            actionType: 'PAYMENT_INITIATION_FAILED',
            targetEntityType: 'PaymentTransaction',
            targetEntityId: prepared.paymentId,
            ipAddress,
            metadata: {
              txRef: prepared.txRef,
              bookingId: prepared.bookingId,
              reason: failureReason,
            },
          },
          trx,
        );
      });

      if (error instanceof DomainException) {
        throw error;
      }
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Unable to reach Chapa payment gateway.',
      );
    }

    // Step 3 (Short ACID TX): persist checkoutUrl, audit log, and Idempotency-Key cache
    const response: InitiatePaymentResponseDto = {
      paymentId: prepared.paymentId,
      bookingId: prepared.bookingId,
      txRef: prepared.txRef,
      amountEtb: prepared.amountEtb,
      currency: 'ETB',
      status: 'PENDING',
      checkoutUrl,
    };

    await this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      await trx
        .updateTable('payment_transactions')
        .set({
          checkout_url: checkoutUrl,
          updated_at_utc: now,
        })
        .where('id', '=', prepared.paymentId)
        .execute();

      await this.auditLogService.record(
        {
          actorId: passengerId,
          actorRole: 'PASSENGER',
          operatorId: prepared.operatorId,
          actionType: 'PAYMENT_INITIATED',
          targetEntityType: 'PaymentTransaction',
          targetEntityId: prepared.paymentId,
          ipAddress,
          metadata: {
            txRef: prepared.txRef,
            bookingId: prepared.bookingId,
            amountEtb: prepared.amountEtb,
          },
        },
        trx,
      );

      if (normalizedKey && requestHash) {
        const lockScope = `${passengerId}:${normalizedKey}:POST:${requestPath}`;
        await sql`SELECT pg_advisory_xact_lock(hashtext(${lockScope}))`.execute(
          trx,
        );
        await trx
          .deleteFrom('idempotency_keys')
          .where('actor_id', '=', passengerId)
          .where('idempotency_key', '=', normalizedKey)
          .where('request_method', '=', 'POST')
          .where('request_path', '=', requestPath)
          .execute();

        await trx
          .insertInto('idempotency_keys')
          .values({
            actor_id: passengerId,
            idempotency_key: normalizedKey,
            request_method: 'POST',
            request_path: requestPath,
            request_hash: requestHash,
            response_status: HttpStatus.CREATED,
            response_body: JSON.parse(JSON.stringify(response)) as Record<
              string,
              unknown
            >,
            created_at_utc: now,
            expires_at_utc: new Date(now.getTime() + 86_400 * 1000),
          })
          .execute();
      }
    });

    return response;
  }

  /**
   * Returns current authoritative payment and booking status (`FR-058`..`FR-061`).
   * Triggers a fallback S2S Chapa verification inquiry when payment is still `PENDING` (`SD-08`).
   */
  async getPaymentStatus(
    passengerId: string,
    txRef: string,
    ipAddress?: string | null,
  ): Promise<PaymentStatusResponseDto> {
    const cleanRef = txRef.trim();
    const initial = await this.databaseService.db
      .selectFrom('payment_transactions as pt')
      .innerJoin('bookings as b', 'b.id', 'pt.booking_id')
      .select([
        'pt.id',
        'pt.status',
        'pt.booking_id',
        'b.passenger_id',
        'b.operator_id',
      ])
      .where('pt.merchant_tx_ref', '=', cleanRef)
      .executeTakeFirst();

    if (!initial) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'PAYMENT_NOT_FOUND',
        'Payment transaction not found.',
      );
    }

    if (initial.passenger_id !== passengerId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You do not have access to this payment transaction.',
      );
    }

    if (initial.status === 'PENDING') {
      try {
        await this.verifyAndSettleTransaction(cleanRef, ipAddress);
      } catch (error) {
        // Polling remains resilient while Chapa is still pending or transiently unreachable.
        if (
          !(error instanceof DomainException) ||
          error.getStatus() !== Number(HttpStatus.BAD_GATEWAY)
        ) {
          throw error;
        }
      }
    }

    const latest = await this.databaseService.db
      .selectFrom('payment_transactions as pt')
      .innerJoin('bookings as b', 'b.id', 'pt.booking_id')
      .select([
        'pt.id',
        'pt.merchant_tx_ref',
        'pt.booking_id',
        'pt.status as payment_status',
        'pt.amount_etb',
        'pt.currency',
        'pt.verified_at_utc',
        'b.status as booking_status',
      ])
      .where('pt.merchant_tx_ref', '=', cleanRef)
      .executeTakeFirstOrThrow();

    return {
      paymentId: latest.id,
      txRef: latest.merchant_tx_ref,
      bookingId: latest.booking_id,
      paymentStatus: latest.payment_status,
      bookingStatus: latest.booking_status,
      amountEtb: Number(latest.amount_etb),
      currency: latest.currency as 'ETB',
      verifiedAtUtc: latest.verified_at_utc
        ? latest.verified_at_utc.toISOString()
        : null,
    };
  }

  /**
   * Validates Chapa webhook cryptographic HMAC signature (`BR-043`), executes idempotent S2S verification
   * (`NFR-012`, `BR-042`), confirms booking + Ed25519 QR tickets or routes to `RECONCILIATION_REQUIRED` (`FR-061`).
   */
  async handleChapaWebhook(
    rawBody: Buffer | undefined,
    signatureHeader: string | string[] | undefined,
    rawPayload: unknown,
    ipAddress?: string | null,
  ): Promise<ChapaWebhookAckDto> {
    const validSignature = this.chapaClientService.verifyWebhookSignature(
      rawBody,
      signatureHeader,
    );

    if (!validSignature) {
      await this.auditLogService.record({
        actorId: null,
        actorRole: null,
        operatorId: null,
        actionType: 'WEBHOOK_INVALID_SIGNATURE',
        targetEntityType: 'PaymentWebhook',
        ipAddress,
        metadata: {
          hasRawBody: Boolean(rawBody && rawBody.length > 0),
          hasSignatureHeader: Boolean(signatureHeader),
        },
      });

      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_WEBHOOK_SIGNATURE',
        'Invalid or missing Chapa webhook signature.',
      );
    }

    if (typeof rawPayload !== 'object' || rawPayload === null) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Webhook payload must be a JSON object.',
      );
    }

    const payloadRecord = rawPayload as Record<string, unknown>;
    const rawTxRef = payloadRecord.tx_ref;
    const rawStatus = payloadRecord.status;

    if (
      typeof rawTxRef !== 'string' ||
      rawTxRef.trim().length === 0 ||
      rawTxRef.trim().length > 64 ||
      typeof rawStatus !== 'string' ||
      rawStatus.trim().length === 0
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Webhook payload must include non-empty tx_ref and status fields.',
      );
    }

    const { idempotent } = await this.verifyAndSettleTransaction(
      rawTxRef.trim(),
      ipAddress,
    );

    return {
      received: true,
      idempotent,
    };
  }

  private async verifyAndSettleTransaction(
    txRef: string,
    ipAddress?: string | null,
  ): Promise<{ idempotent: boolean }> {
    const existing = await this.databaseService.db
      .selectFrom('payment_transactions')
      .select(['id', 'status'])
      .where('merchant_tx_ref', '=', txRef)
      .executeTakeFirst();

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'PAYMENT_NOT_FOUND',
        'Payment transaction reference not found.',
      );
    }

    if (existing.status !== 'PENDING') {
      return { idempotent: true };
    }

    // Execute authoritative Chapa verification strictly outside DB locks (`BR-042`).
    const verified = await this.chapaClientService.verifyTransaction(txRef);
    if (verified.status === 'pending') {
      return { idempotent: false };
    }

    return this.databaseService.withTransaction(async (trx) => {
      const now = new Date();
      const payment = await trx
        .selectFrom('payment_transactions')
        .selectAll()
        .where('id', '=', existing.id)
        .forUpdate()
        .executeTakeFirstOrThrow();

      if (payment.status !== 'PENDING') {
        return { idempotent: true };
      }

      const booking = await trx
        .selectFrom('bookings')
        .selectAll()
        .where('id', '=', payment.booking_id)
        .forUpdate()
        .executeTakeFirstOrThrow();

      if (verified.status === 'failed') {
        await trx
          .updateTable('payment_transactions')
          .set({
            status: 'FAILED',
            gateway_tx_id: verified.gatewayReference,
            failure_reason: 'Transaction failed or was cancelled at gateway.',
            updated_at_utc: now,
          })
          .where('id', '=', payment.id)
          .execute();

        await this.notificationQueueService.enqueueForUsers(trx, [
          {
            userId: booking.passenger_id,
            bookingId: booking.id,
            eventType: 'PAYMENT_FAILED',
            titleEn: 'Payment Unsuccessful',
            titleAm: 'ክፍያው አልተሳካም',
            bodyEn: `Your payment attempt (${payment.merchant_tx_ref}) for booking ${booking.booking_reference} did not succeed. If your seat hold is still active, you may retry payment.`,
            bodyAm: `ለቦታ ማስያዝ ${booking.booking_reference} ያደረጉት ክፍያ (${payment.merchant_tx_ref}) አልተሳካም። የመቀመጫ ማቆያ ጊዜዎ ካላለፈ እንደገና መክፈል ይችላሉ።`,
          },
        ]);

        await this.auditLogService.record(
          {
            actorId: null,
            actorRole: null,
            operatorId: booking.operator_id,
            actionType: 'PAYMENT_FAILED',
            targetEntityType: 'PaymentTransaction',
            targetEntityId: payment.id,
            ipAddress,
            metadata: {
              txRef: payment.merchant_tx_ref,
              bookingId: booking.id,
              gatewayReference: verified.gatewayReference,
            },
          },
          trx,
        );

        return { idempotent: false };
      }

      if (!this.doesVerifiedTransactionMatchPayment(verified, payment.merchant_tx_ref, Number(payment.amount_etb))) {
        await trx
          .updateTable('payment_transactions')
          .set({
            status: 'RECONCILIATION_REQUIRED',
            gateway_tx_id: verified.gatewayReference,
            verified_at_utc: now,
            failure_reason: `Chapa S2S mismatch (verified amount=${String(verified.amountEtb)}, currency=${String(verified.currency)}, tx_ref=${verified.txRef})`,
            updated_at_utc: now,
          })
          .where('id', '=', payment.id)
          .execute();

        await this.alertPassengerAndAdmins(trx, {
          passengerId: booking.passenger_id,
          bookingId: booking.id,
          eventType: 'PAYMENT_MISMATCH_RECONCILIATION',
          passengerTitleEn: 'Payment Under Verification',
          passengerTitleAm: 'ክፍያዎ በማጣራት ላይ ነው',
          passengerBodyEn: `Your payment (${payment.merchant_tx_ref}) requires administrative review due to an amount or currency discrepancy.`,
          passengerBodyAm: `ክፍያዎ (${payment.merchant_tx_ref}) በመጠን ወይም በገንዘብ አይነት ልዩነት ምክንያት በአስተዳዳሪ እየተጣራ ነው።`,
          adminBody: `Amount/currency mismatch on tx_ref ${payment.merchant_tx_ref} for booking ${booking.booking_reference}.`,
        });

        await this.auditLogService.record(
          {
            actorId: null,
            actorRole: null,
            operatorId: booking.operator_id,
            actionType: 'PAYMENT_MISMATCH_RECONCILIATION',
            targetEntityType: 'PaymentTransaction',
            targetEntityId: payment.id,
            ipAddress,
            metadata: {
              txRef: payment.merchant_tx_ref,
              expectedAmountEtb: Number(payment.amount_etb),
              verifiedAmountEtb: verified.amountEtb,
              verifiedCurrency: verified.currency,
            },
          },
          trx,
        );

        return { idempotent: false };
      }

      // Check existing settled payments (duplicate retry attempt) and lock hold, trip, passengers, seats
      const priorSettled = await trx
        .selectFrom('payment_transactions')
        .select('id')
        .where('booking_id', '=', booking.id)
        .where('status', 'in', ['SUCCESSFUL', 'PARTIALLY_REFUNDED', 'REFUNDED'])
        .executeTakeFirst();

      const hold = booking.seat_hold_id
        ? await trx
            .selectFrom('seat_holds')
            .selectAll()
            .where('id', '=', booking.seat_hold_id)
            .forUpdate()
            .executeTakeFirst()
        : undefined;

      const trip = await trx
        .selectFrom('trips')
        .select(['id', 'operator_id', 'status', 'departure_time_utc'])
        .where('id', '=', booking.trip_id)
        .forShare()
        .executeTakeFirstOrThrow();

      const bookingPassengers = await trx
        .selectFrom('booking_passengers')
        .select(['id', 'trip_seat_id', 'seat_label', 'is_active_allocation'])
        .where('booking_id', '=', booking.id)
        .orderBy('seat_label', 'asc')
        .forUpdate()
        .execute();

      const seatIds = bookingPassengers.map((bp) => bp.trip_seat_id);
      const lockedSeats =
        seatIds.length > 0
          ? await trx
              .selectFrom('trip_seat_inventory')
              .selectAll()
              .where('trip_id', '=', booking.trip_id)
              .where('id', 'in', seatIds)
              .orderBy('seat_label', 'asc')
              .forUpdate()
              .execute()
          : [];

      const canSafelyConfirm = this.evaluateSeatConfirmationEligibility({
        now,
        bookingStatus: booking.status,
        tripStatus: trip.status,
        priorSettledPaymentExists: Boolean(priorSettled),
        hold,
        expectedSeatCount: booking.seat_count,
        lockedSeats,
      });

      if (!canSafelyConfirm) {
        // Late payment or lost seat protection (`FR-061`, `BR-033`, `BR-048`): never displace new seat owners.
        if (booking.status === 'PENDING_PAYMENT') {
          await trx
            .updateTable('bookings')
            .set({ status: 'EXPIRED', updated_at_utc: now })
            .where('id', '=', booking.id)
            .execute();

          await trx
            .updateTable('booking_passengers')
            .set({ is_active_allocation: false })
            .where('booking_id', '=', booking.id)
            .where('is_active_allocation', '=', true)
            .execute();
        }

        if (hold && hold.status === 'ACTIVE') {
          await trx
            .updateTable('seat_holds')
            .set({ status: 'EXPIRED' })
            .where('id', '=', hold.id)
            .execute();
        }

        // Update payment to RECONCILIATION_REQUIRED *before* inserting refund_transactions (`trg_enforce_refund_ceiling`)
        await trx
          .updateTable('payment_transactions')
          .set({
            status: 'RECONCILIATION_REQUIRED',
            gateway_tx_id: verified.gatewayReference,
            verified_at_utc: now,
            failure_reason:
              'Verified payment arrived after hold expiry and seats were claimed by another booking or trip cancelled.',
            updated_at_utc: now,
          })
          .where('id', '=', payment.id)
          .execute();

        await trx
          .insertInto('refund_transactions')
          .values({
            payment_id: payment.id,
            booking_id: booking.id,
            operator_id: booking.operator_id,
            amount_etb: payment.amount_etb,
            refund_percent: 100,
            reason:
              'Automatic 100% refund queued for late verified payment after seat release (FR-061).',
            status: 'PENDING',
          })
          .execute();

        await this.alertPassengerAndAdmins(trx, {
          passengerId: booking.passenger_id,
          bookingId: booking.id,
          eventType: 'RECONCILIATION_REQUIRED',
          passengerTitleEn: 'Late Payment Flagged — Full Refund Queued',
          passengerTitleAm: 'የዘገየ ክፍያ — ሙሉ ተመላሽ ገንዘብ ተመዝግቧል',
          passengerBodyEn: `Your payment (${payment.merchant_tx_ref}) cleared after your seat hold expired and the seats were taken. A 100% refund has been queued automatically.`,
          passengerBodyAm: `ክፍያዎ (${payment.merchant_tx_ref}) የመቀመጫ ማቆያ ጊዜዎ ካለፈ እና መቀመጫዎቹ ከተያዙ በኋላ ስለደረሰ 100% ተመላሽ ገንዘብ በራስ-ሰር ተመዝግቧል።`,
          adminBody: `Reconciliation required: late Chapa payment ${payment.merchant_tx_ref} (${payment.amount_etb} ETB) on expired/claimed booking ${booking.booking_reference}; 100% refund PENDING.`,
        });

        await this.auditLogService.record(
          {
            actorId: null,
            actorRole: null,
            operatorId: booking.operator_id,
            actionType: 'PAYMENT_RECONCILIATION_REQUIRED',
            targetEntityType: 'PaymentTransaction',
            targetEntityId: payment.id,
            ipAddress,
            metadata: {
              txRef: payment.merchant_tx_ref,
              bookingId: booking.id,
              amountEtb: Number(payment.amount_etb),
              gatewayReference: verified.gatewayReference,
            },
          },
          trx,
        );

        return { idempotent: false };
      }

      // Confirmation transition (`SD-09`): Payment SUCCESSFUL + Hold CONSUMED + Booking CONFIRMED + Seats BOOKED + N Tickets ACTIVE
      await trx
        .updateTable('payment_transactions')
        .set({
          status: 'SUCCESSFUL',
          gateway_tx_id: verified.gatewayReference,
          verified_at_utc: now,
          updated_at_utc: now,
        })
        .where('id', '=', payment.id)
        .execute();

      if (hold && hold.status !== 'CONSUMED') {
        await trx
          .updateTable('seat_holds')
          .set({ status: 'CONSUMED' })
          .where('id', '=', hold.id)
          .execute();
      }

      if (booking.status === 'EXPIRED') {
        await trx
          .updateTable('booking_passengers')
          .set({ is_active_allocation: true })
          .where('booking_id', '=', booking.id)
          .execute();
      }

      await trx
        .updateTable('bookings')
        .set({
          status: 'CONFIRMED',
          confirmed_at_utc: now,
          updated_at_utc: now,
        })
        .where('id', '=', booking.id)
        .execute();

      await trx
        .updateTable('trip_seat_inventory')
        .set({
          status: 'BOOKED',
          seat_hold_id: null,
          hold_expires_at_utc: null,
          version: sql`version + 1`,
          updated_at_utc: now,
        })
        .where('id', 'in', seatIds)
        .execute();

      const issuedTickets = await this.ticketsService.issueTicketsForBooking(
        trx,
        {
          bookingId: booking.id,
          bookingReference: booking.booking_reference,
          tripId: trip.id,
          operatorId: trip.operator_id,
          departureTimeUtc: trip.departure_time_utc,
          now,
        },
      );

      await this.notificationQueueService.enqueueForUsers(trx, [
        {
          userId: booking.passenger_id,
          bookingId: booking.id,
          eventType: 'BOOKING_CONFIRMED',
          titleEn: 'Booking Confirmed — E-Tickets Ready',
          titleAm: 'ቦታ ማስያዝዎ ተረጋግጧል — ቲኬቶችዎ ዝግጁ ናቸው',
          bodyEn: `Booking ${booking.booking_reference} is confirmed (${issuedTickets.length} e-ticket(s)). Departure (EAT): ${formatEatIso(trip.departure_time_utc)}.`,
          bodyAm: `ቦታ ማስያዝ ${booking.booking_reference} ተረጋግጧል (${issuedTickets.length} የኤሌክትሮኒክስ ቲኬት)። መነሻ (EAT): ${formatEatIso(trip.departure_time_utc)}።`,
        },
      ]);

      await this.auditLogService.record(
        {
          actorId: null,
          actorRole: null,
          operatorId: booking.operator_id,
          actionType: 'PAYMENT_VERIFIED_BOOKING_CONFIRMED',
          targetEntityType: 'Booking',
          targetEntityId: booking.id,
          ipAddress,
          metadata: {
            paymentId: payment.id,
            txRef: payment.merchant_tx_ref,
            gatewayReference: verified.gatewayReference,
            ticketCount: issuedTickets.length,
          },
        },
        trx,
      );

      return { idempotent: false };
    });
  }

  private doesVerifiedTransactionMatchPayment(
    verified: ChapaVerifiedTransaction,
    expectedTxRef: string,
    expectedAmountEtb: number,
  ): boolean {
    if (verified.txRef !== expectedTxRef) {
      return false;
    }
    if (verified.currency !== 'ETB') {
      return false;
    }
    if (verified.amountEtb === null) {
      return false;
    }
    return Math.abs(verified.amountEtb - expectedAmountEtb) < 0.01;
  }

  private evaluateSeatConfirmationEligibility(params: {
    now: Date;
    bookingStatus: string;
    tripStatus: string;
    priorSettledPaymentExists: boolean;
    hold?: { id: string; status: string; expires_at_utc: Date };
    expectedSeatCount: number;
    lockedSeats: ReadonlyArray<{
      status: SeatStatus;
      seat_hold_id: string | null;
      hold_expires_at_utc: Date | null;
    }>;
  }): boolean {
    if (params.priorSettledPaymentExists) {
      return false;
    }
    if (params.tripStatus !== 'PUBLISHED') {
      return false;
    }
    if (
      params.bookingStatus !== 'PENDING_PAYMENT' &&
      params.bookingStatus !== 'EXPIRED'
    ) {
      return false;
    }
    if (!params.hold || params.hold.status === 'RELEASED') {
      return false;
    }
    if (params.lockedSeats.length !== params.expectedSeatCount) {
      return false;
    }

    const holdStillValid =
      params.hold.status === 'ACTIVE' &&
      params.hold.expires_at_utc.getTime() > params.now.getTime();

    if (holdStillValid) {
      return params.lockedSeats.every(
        (seat) =>
          seat.status === 'HELD' && seat.seat_hold_id === params.hold?.id,
      );
    }

    // Expired hold recovery (`SD-11`): permitted ONLY when ALL seats remained unclaimed (AVAILABLE or orphaned same hold).
    return params.lockedSeats.every(
      (seat) =>
        seat.status === 'AVAILABLE' ||
        (seat.status === 'HELD' && seat.seat_hold_id === params.hold?.id),
    );
  }

  private async alertPassengerAndAdmins(
    trx: Transaction<Database>,
    params: {
      passengerId: string;
      bookingId: string;
      eventType: string;
      passengerTitleEn: string;
      passengerTitleAm: string;
      passengerBodyEn: string;
      passengerBodyAm: string;
      adminBody: string;
    },
  ): Promise<void> {
    const activeAdmins = await trx
      .selectFrom('users')
      .select('id')
      .where('role', '=', 'SYSTEM_ADMIN')
      .where('status', '=', 'ACTIVE')
      .execute();

    const notifications = [
      {
        userId: params.passengerId,
        bookingId: params.bookingId,
        eventType: params.eventType,
        titleEn: params.passengerTitleEn,
        titleAm: params.passengerTitleAm,
        bodyEn: params.passengerBodyEn,
        bodyAm: params.passengerBodyAm,
      },
      ...activeAdmins.map((admin) => ({
        userId: admin.id,
        bookingId: params.bookingId,
        eventType: params.eventType,
        titleEn: `[Reconciliation Alert] ${params.eventType}`,
        titleAm: `[Reconciliation Alert] ${params.eventType}`,
        bodyEn: params.adminBody,
        bodyAm: params.adminBody,
      })),
    ];

    await this.notificationQueueService.enqueueForUsers(trx, notifications);
  }

  private async allocateUniqueTxRef(trx: Transaction<Database>): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `BTE-TX-${randomBytes(5).toString('hex').toUpperCase()}`;
      const existing = await trx
        .selectFrom('payment_transactions')
        .select('id')
        .where('merchant_tx_ref', '=', candidate)
        .executeTakeFirst();
      if (!existing) {
        return candidate;
      }
    }
    throw new Error('Unable to allocate unique merchant_tx_ref.');
  }
}
