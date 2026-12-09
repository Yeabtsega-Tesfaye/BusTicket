import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { PaginationMeta } from '../src/common/dto/pagination-query.dto';
import type { ErrorResponseBody } from '../src/common/filters/http-exception.filter';
import { DatabaseService } from '../src/database/database.service';
import type { AuthTokenResponseDto } from '../src/modules/auth/dto/auth.dto';
import { AuthMailService } from '../src/modules/auth/services/auth-mail.service';
import { AuthRateLimitService } from '../src/modules/auth/services/auth-rate-limit.service';
import { PasswordHashService } from '../src/modules/auth/services/password-hash.service';
import type { BookingDetailDto } from '../src/modules/bookings/dto/bookings.dto';
import type { BusDto } from '../src/modules/buses/dto/buses.dto';
import type { SeatHoldResponseDto } from '../src/modules/holds/dto/holds.dto';
import { HoldExpirationService } from '../src/modules/holds/hold-expiration.service';
import type { LocationDto } from '../src/modules/locations/dto/locations.dto';
import type { NotificationItemDto } from '../src/modules/notifications/dto/notifications.dto';
import { FcmSenderService } from '../src/modules/notifications/fcm-sender.service';
import { NotificationQueueService } from '../src/modules/notifications/notification-queue.service';
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import { ChapaClientService } from '../src/modules/payments/chapa-client.service';
import type {
  ChapaWebhookAckDto,
  InitiatePaymentResponseDto,
  PaymentStatusResponseDto,
} from '../src/modules/payments/dto/payments.dto';
import type { DirectRouteDto } from '../src/modules/routes/dto/routes.dto';
import type { ElectronicTicketDto } from '../src/modules/tickets/dto/tickets.dto';
import { TicketCryptoService } from '../src/modules/tickets/ticket-crypto.service';
import type { TripSummaryDto } from '../src/modules/trips/dto/trips.dto';

function randomMobile(): string {
  return `+2519${String(randomInt(10_000_000, 99_999_999))}`;
}

function buildTwelveSeatLayout(): {
  rows: number;
  columns: number;
  cells: Array<{
    rowNumber: number;
    columnNumber: number;
    cellType: 'SEAT' | 'AISLE' | 'DRIVER';
    seatLabel?: string;
    positionType?: 'WINDOW' | 'AISLE' | 'MIDDLE';
  }>;
} {
  const cells: Array<{
    rowNumber: number;
    columnNumber: number;
    cellType: 'SEAT' | 'AISLE' | 'DRIVER';
    seatLabel?: string;
    positionType?: 'WINDOW' | 'AISLE' | 'MIDDLE';
  }> = [
    { rowNumber: 1, columnNumber: 1, cellType: 'DRIVER' },
    { rowNumber: 1, columnNumber: 2, cellType: 'AISLE' },
    { rowNumber: 1, columnNumber: 3, cellType: 'AISLE' },
  ];

  for (let i = 1; i <= 6; i += 1) {
    const row = i + 1;
    cells.push({
      rowNumber: row,
      columnNumber: 1,
      cellType: 'SEAT',
      seatLabel: `${i}A`,
      positionType: 'WINDOW',
    });
    cells.push({
      rowNumber: row,
      columnNumber: 2,
      cellType: 'AISLE',
    });
    cells.push({
      rowNumber: row,
      columnNumber: 3,
      cellType: 'SEAT',
      seatLabel: `${i}B`,
      positionType: 'WINDOW',
    });
  }

  return { rows: 7, columns: 3, cells };
}

describe('Chapa Payments, 10x Webhook Idempotency, Late Reconciliation, Ed25519 QR Tickets & Async Notifications (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let chapaClient: ChapaClientService;
  let ticketCrypto: TicketCryptoService;
  let notificationQueue: NotificationQueueService;
  let fcmSender: FcmSenderService;
  let holdExpiration: HoldExpirationService;
  let rateLimitService: AuthRateLimitService;
  let webhookSecret: string;

  let adminToken: string;
  let managerToken: string;
  let passengerAToken: string;
  let passengerAId: string;
  let passengerBToken: string;
  let passengerBId: string;
  let tripId: string;

  function signWebhookRawBody(rawJson: string): string {
    return createHmac('sha256', webhookSecret).update(rawJson).digest('hex');
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.listen(0);

    dbService = moduleRef.get(DatabaseService);
    chapaClient = moduleRef.get(ChapaClientService);
    ticketCrypto = moduleRef.get(TicketCryptoService);
    notificationQueue = moduleRef.get(NotificationQueueService);
    await notificationQueue.onModuleDestroy();
    fcmSender = moduleRef.get(FcmSenderService);
    holdExpiration = moduleRef.get(HoldExpirationService);
    rateLimitService = moduleRef.get(AuthRateLimitService);
    const configService = moduleRef.get(ConfigService);
    const passwordHashService = moduleRef.get(PasswordHashService);
    const authMailService = moduleRef.get(AuthMailService);

    webhookSecret =
      configService.get<string>('CHAPA_WEBHOOK_SECRET') ??
      'dev-chapa-webhook-secret-change-in-production';

    jest
      .spyOn(authMailService, 'sendOperatorDecisionEmail')
      .mockResolvedValue(undefined);
    jest
      .spyOn(authMailService, 'sendVerificationOtp')
      .mockResolvedValue(undefined);
    jest
      .spyOn(authMailService, 'sendPasswordResetToken')
      .mockResolvedValue(undefined);

    const tag = randomUUID().slice(0, 6);
    await dbService.db
      .updateTable('notification_records')
      .set({ delivery_status: 'FAILED', last_error: 'Drained prior test rows' })
      .where('delivery_status', '=', 'QUEUED')
      .execute();
    const passHash = await passwordHashService.hash('TestPass#2026');
    const adminEmail = `s5-admin-${tag}@bte.test`;

    await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Slice 5 Admin',
        email: adminEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'SYSTEM_ADMIN',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .execute();

    const pAEmail = `s5-pax-a-${tag}@bte.test`;
    const paxA = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Abebe Alpha',
        email: pAEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'am',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    passengerAId = paxA.id;

    await dbService.db
      .insertInto('passenger_profiles')
      .values({
        user_id: passengerAId,
        fcm_device_token: `fcm-token-alpha-${tag}`,
        notify_via_push: true,
        notify_via_email: true,
      })
      .execute();

    const pBEmail = `s5-pax-b-${tag}@bte.test`;
    const paxB = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Kebede Beta',
        email: pBEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    passengerBId = paxB.id;

    const server = app.getHttpServer() as App;
    adminToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: adminEmail, password: 'TestPass#2026' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    passengerAToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: pAEmail, password: 'TestPass#2026' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    passengerBToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: pBEmail, password: 'TestPass#2026' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    const origin = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Addis S5 ${tag}`,
          nameAm: `አዲስ S5 ${tag}`,
          region: 'Addis Ababa',
          terminalNameEn: `Megenagna ${tag}`,
          terminalNameAm: `መገናኛ ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const dest = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Jimma S5 ${tag}`,
          nameAm: `ጅማ S5 ${tag}`,
          region: 'Oromia',
          terminalNameEn: `Jimma Main ${tag}`,
          terminalNameAm: `ጅማ ዋና ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const mgrEmail = `s5-mgr-${tag}@bte.test`;
    const op = (
      await request(server)
        .post('/api/v1/operators/register')
        .send({
          legalName: `Walya Bus S5 ${tag}`,
          licenseNumber: `LIC-S5-${tag}`,
          contactEmail: `op-s5-${tag}@bte.test`,
          contactPhone: '0115518899',
          managerFullName: 'Manager S5',
          managerEmail: mgrEmail,
          managerPassword: 'ManagerPass#1',
        })
        .expect(201)
    ).body as OperatorProfileDto;

    await request(server)
      .post(`/api/v1/admin/operators/${op.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    managerToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: mgrEmail, password: 'ManagerPass#1' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    const bus = (
      await request(server)
        .post('/api/v1/operator/buses')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          plateNumber: `ET-S5-${tag.toUpperCase()}`,
          model: 'Yutong VIP',
          busClass: 'VIP',
          seatCapacity: 12,
        })
        .expect(201)
    ).body as BusDto;

    await request(server)
      .put(`/api/v1/operator/buses/${bus.id}/seat-layout`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send(buildTwelveSeatLayout())
      .expect(200);

    const route = (
      await request(server)
        .post('/api/v1/operator/routes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          originLocationId: origin.id,
          destinationLocationId: dest.id,
          estimatedDurationMinutes: 390,
          distanceKm: 355,
        })
        .expect(201)
    ).body as DirectRouteDto;

    const depUtc = new Date(Date.now() + 72 * 3600_000);
    const arrUtc = new Date(depUtc.getTime() + 6.5 * 3600_000);
    const trip = (
      await request(server)
        .post('/api/v1/operator/trips')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          routeId: route.id,
          busId: bus.id,
          departureTimeUtc: depUtc.toISOString(),
          estimatedArrivalTimeUtc: arrUtc.toISOString(),
          baseFareEtb: 950,
          publishImmediately: true,
        })
        .expect(201)
    ).body as TripSummaryDto;
    tripId = trip.id;
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  async function holdAndBook(
    token: string,
    seatLabels: string[],
  ): Promise<BookingDetailDto> {
    const server = app.getHttpServer() as App;
    const hold = (
      await request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${token}`)
        .send({ seatLabels })
        .expect(201)
    ).body as SeatHoldResponseDto;

    return (
      await request(server)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${token}`)
        .send({
          holdId: hold.holdId,
          travelers: seatLabels.map((lbl, idx) => ({
            seatLabel: lbl,
            fullName: `Traveler ${lbl}`,
            phone: `091100010${idx}`,
          })),
        })
        .expect(201)
    ).body as BookingDetailDto;
  }

  it('handles gateway failure retry (SD-10), rejects invalid webhook HMAC (401 + audit), confirms 10x idempotently (NFR-012) with Ed25519 QR tickets (NFR-004), and delivers notifications with backoff', async () => {
    const server = app.getHttpServer() as App;
    const booking = await holdAndBook(passengerAToken, ['1A', '1B']);

    // 1. Outbound gateway failure (`502`) records FAILED payment row while leaving booking/hold intact for retry (SD-10)
    const initSpy = jest
      .spyOn(chapaClient, 'initializeTransaction')
      .mockRejectedValueOnce(new Error('Simulated network outage'))
      .mockResolvedValue({
        checkoutUrl: 'https://checkout.chapa.co/checkout/payment/test-123',
      });

    await request(server)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .send({ bookingId: booking.id })
      .expect(502);

    expect(initSpy).toHaveBeenCalledTimes(1);

    const failedAttempt = await dbService.db
      .selectFrom('payment_transactions')
      .select(['status', 'merchant_tx_ref'])
      .where('booking_id', '=', booking.id)
      .executeTakeFirstOrThrow();
    expect(failedAttempt.status).toBe('FAILED');

    // 2. Retry within hold succeeds with fresh tx_ref + Idempotency-Key replay support
    const idemKey = randomUUID();
    const init1 = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .set('Idempotency-Key', idemKey)
        .send({
          bookingId: booking.id,
          returnUrl: 'https://busticket.local/payments/done',
        })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    const init2 = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .set('Idempotency-Key', idemKey)
        .send({
          bookingId: booking.id,
          returnUrl: 'https://busticket.local/payments/done',
        })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    expect(init1.paymentId).toBe(init2.paymentId);
    expect(init1.txRef).not.toBe(failedAttempt.merchant_tx_ref);
    expect(init1.amountEtb).toBe(1900);
    expect(init1.currency).toBe('ETB');
    expect(init1.status).toBe('PENDING');

    // 3. Invalid/missing HMAC signature rejected (`401`) and logged in immutable `audit_logs`
    const badRawJson = JSON.stringify({
      event: 'charge.success',
      tx_ref: init1.txRef,
      status: 'success',
    });

    const badSigRes = await request(server)
      .post('/api/v1/webhooks/chapa')
      .set('Content-Type', 'application/json')
      .set('x-chapa-signature', '0'.repeat(64))
      .send(badRawJson)
      .expect(401);
    expect((badSigRes.body as ErrorResponseBody).error.code).toBe(
      'INVALID_WEBHOOK_SIGNATURE',
    );

    const sigAudit = await dbService.db
      .selectFrom('audit_logs')
      .select('action_type')
      .where('action_type', '=', 'WEBHOOK_INVALID_SIGNATURE')
      .executeTakeFirst();
    expect(sigAudit?.action_type).toBe('WEBHOOK_INVALID_SIGNATURE');

    // 4. 10x duplicate signed webhook replay idempotency gate (`NFR-012`) + Chapa S2S verification
    const verifySpy = jest
      .spyOn(chapaClient, 'verifyTransaction')
      .mockResolvedValue({
        status: 'success',
        txRef: init1.txRef,
        gatewayReference: `CHAPA-GW-${init1.txRef}`,
        amountEtb: 1900,
        currency: 'ETB',
      });

    const webhookRawJson = JSON.stringify({
      event: 'charge.success',
      tx_ref: init1.txRef,
      reference: `CHAPA-GW-${init1.txRef}`,
      status: 'success',
      amount: '1900.00',
      currency: 'ETB',
      first_name: 'Abebe', // Extra Chapa sandbox field handled gracefully
    });
    const validSig = signWebhookRawBody(webhookRawJson);

    const acks: ChapaWebhookAckDto[] = [];
    for (let i = 0; i < 10; i += 1) {
      const ackRes = await request(server)
        .post('/api/v1/webhooks/chapa')
        .set('Content-Type', 'application/json')
        .set('x-chapa-signature', validSig)
        .send(webhookRawJson)
        .expect(200);
      acks.push(ackRes.body as ChapaWebhookAckDto);
    }

    expect(acks[0]).toEqual({ received: true, idempotent: false });
    for (let i = 1; i < 10; i += 1) {
      expect(acks[i]).toEqual({ received: true, idempotent: true });
    }
    expect(verifySpy).toHaveBeenCalledTimes(1);

    // Booking confirmed, seats BOOKED, hold CONSUMED
    const confirmedBooking = (
      await request(server)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as BookingDetailDto;
    expect(confirmedBooking.bookingStatus).toBe('CONFIRMED');
    expect(confirmedBooking.latestPaymentStatus).toBe('SUCCESSFUL');
    expect(confirmedBooking.holdExpiresAtUtc).toBeNull();

    // 5. Fetch individual Ed25519-signed QR e-tickets (`FR-062`..`FR-067`, `NFR-004`)
    const ticketsRes = (
      await request(server)
        .get(`/api/v1/bookings/${booking.id}/tickets`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as { bookingId: string; tickets: ElectronicTicketDto[] };

    expect(ticketsRes.bookingId).toBe(booking.id);
    expect(ticketsRes.tickets).toHaveLength(2);
    expect(ticketsRes.tickets.map((t) => t.seatLabel)).toEqual(['1A', '1B']);

    for (const ticket of ticketsRes.tickets) {
      expect(ticket.status).toBe('ACTIVE');
      expect(ticket.ticketId).toMatch(/^TKT-\d{6}-[0-9A-F]{6}$/);
      expect(ticket.originAm).toContain('አዲስ');
      expect(ticket.destinationAm).toContain('ጅማ');
      const claims = ticketCrypto.verifySignedQrToken(ticket.signedQrPayload);
      expect(claims).not.toBeNull();
      expect(claims?.tid).toBe(ticket.ticketId);
      expect(claims?.bid).toBe(booking.id);
      expect(claims?.st).toBe(ticket.seatLabel);
    }

    // Retrieve single ticket by human-readable `ticketId` & enforce ownership (403 for Passenger B)
    const firstTicket = ticketsRes.tickets[0]!;
    const singleTicket = (
      await request(server)
        .get(`/api/v1/tickets/${firstTicket.ticketId}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as ElectronicTicketDto;
    expect(singleTicket.id).toBe(firstTicket.id);

    await request(server)
      .get(`/api/v1/tickets/${firstTicket.ticketId}`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    // 6. Notification worker + retry recovery + bilingual inbox (`FR-087`..`FR-090`)
    const emailSpy = jest
      .spyOn(notificationQueue, 'dispatchEmail')
      .mockResolvedValue(undefined);
    const pushSpy = jest
      .spyOn(fcmSender, 'sendPush')
      .mockRejectedValueOnce(new Error('Transient FCM error'))
      .mockResolvedValue(undefined);

    const t0 = new Date();
    await notificationQueue.processQueuedNotifications(t0);

    const afterPass1 = await dbService.db
      .selectFrom('notification_records')
      .select(['channel', 'delivery_status', 'retry_count', 'language'])
      .where('booking_id', '=', booking.id)
      .execute();

    const emailRow1 = afterPass1.find((n) => n.channel === 'EMAIL');
    const pushRow1 = afterPass1.find((n) => n.channel === 'FCM_PUSH');
    expect(emailRow1?.language).toBe('am');
    expect(emailRow1?.delivery_status).toBe('SENT');
    expect(pushRow1?.delivery_status).toBe('QUEUED');
    expect(pushRow1?.retry_count).toBe(1);

    // Advance clock past exponential backoff delay -> retry recovers to SENT
    await notificationQueue.processQueuedNotifications(
      new Date(t0.getTime() + 60_000),
    );
    expect(emailSpy).toHaveBeenCalled();
    expect(pushSpy).toHaveBeenCalledTimes(2);

    const pushRow2 = await dbService.db
      .selectFrom('notification_records')
      .select('delivery_status')
      .where('booking_id', '=', booking.id)
      .where('channel', '=', 'FCM_PUSH')
      .executeTakeFirstOrThrow();
    expect(pushRow2.delivery_status).toBe('SENT');

    // User notification inbox + mark read + cross-user 403 check
    const unreadRes = (
      await request(server)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .query({ unreadOnly: 'true' })
        .expect(200)
    ).body as { data: NotificationItemDto[]; pagination: PaginationMeta };
    expect(unreadRes.data.length).toBeGreaterThanOrEqual(1);
    const targetNotifId = unreadRes.data[0]!.id;

    await request(server)
      .patch(`/api/v1/notifications/${targetNotifId}/read`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    const markedRead = (
      await request(server)
        .patch(`/api/v1/notifications/${targetNotifId}/read`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as NotificationItemDto;
    expect(markedRead.readAtUtc).not.toBeNull();
  });

  it('supports GET /payments/:txRef/status fallback verification (SD-08) and flags amount mismatch as RECONCILIATION_REQUIRED', async () => {
    const server = app.getHttpServer() as App;
    const bookingOk = await holdAndBook(passengerAToken, ['2A']);
    const bookingMismatch = await holdAndBook(passengerAToken, ['2B']);

    jest.spyOn(chapaClient, 'initializeTransaction').mockResolvedValue({
      checkoutUrl: 'https://checkout.chapa.co/checkout/payment/test-status',
    });

    const payOk = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ bookingId: bookingOk.id })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    // Poll /payments/:txRef/status triggers S2S verify fallback & confirms booking cleanly
    jest.spyOn(chapaClient, 'verifyTransaction').mockResolvedValueOnce({
      status: 'success',
      txRef: payOk.txRef,
      gatewayReference: `GW-STATUS-${payOk.txRef}`,
      amountEtb: 950,
      currency: 'ETB',
    });

    const pollRes = (
      await request(server)
        .get(`/api/v1/payments/${payOk.txRef}/status`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as PaymentStatusResponseDto;

    expect(pollRes.paymentStatus).toBe('SUCCESSFUL');
    expect(pollRes.bookingStatus).toBe('CONFIRMED');
    expect(pollRes.verifiedAtUtc).not.toBeNull();

    // Another passenger cannot inspect payOk status
    await request(server)
      .get(`/api/v1/payments/${payOk.txRef}/status`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    // Mismatched amount returned by Chapa S2S -> RECONCILIATION_REQUIRED without confirming booking
    const payMismatch = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ bookingId: bookingMismatch.id })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    jest.spyOn(chapaClient, 'verifyTransaction').mockResolvedValueOnce({
      status: 'success',
      txRef: payMismatch.txRef,
      gatewayReference: `GW-BAD-${payMismatch.txRef}`,
      amountEtb: 100, // Mismatch vs 950 ETB
      currency: 'ETB',
    });

    const mismatchWebhookRaw = JSON.stringify({
      event: 'charge.success',
      tx_ref: payMismatch.txRef,
      status: 'success',
    });
    await request(server)
      .post('/api/v1/webhooks/chapa')
      .set('Content-Type', 'application/json')
      .set('x-chapa-signature', signWebhookRawBody(mismatchWebhookRaw))
      .send(mismatchWebhookRaw)
      .expect(200);

    const mismatchStatus = (
      await request(server)
        .get(`/api/v1/payments/${payMismatch.txRef}/status`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as PaymentStatusResponseDto;
    expect(mismatchStatus.paymentStatus).toBe('RECONCILIATION_REQUIRED');
    expect(mismatchStatus.bookingStatus).toBe('PENDING_PAYMENT');
  });

  it('protects new seat owner on late payment after hold expiry (FR-061, BR-033, BR-048), flags RECONCILIATION_REQUIRED, queues 100% refund, and notifies Passenger + Admin', async () => {
    const server = app.getHttpServer() as App;
    const lateBookingA = await holdAndBook(passengerAToken, ['3A']);

    jest.spyOn(chapaClient, 'initializeTransaction').mockResolvedValue({
      checkoutUrl: 'https://checkout.chapa.co/checkout/payment/test-late',
    });

    const payLateA = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ bookingId: lateBookingA.id })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    // Expire Passenger A's hold via sweeper -> Booking A = EXPIRED, seat 3A = AVAILABLE
    const pastTime = new Date(Date.now() - 120_000);
    await dbService.db
      .updateTable('seat_holds')
      .set({
        created_at_utc: new Date(pastTime.getTime() - 600_000),
        expires_at_utc: pastTime,
      })
      .where('trip_id', '=', tripId)
      .where('passenger_id', '=', passengerAId)
      .where('status', '=', 'ACTIVE')
      .execute();
    await dbService.db
      .updateTable('trip_seat_inventory')
      .set({ hold_expires_at_utc: pastTime })
      .where('trip_id', '=', tripId)
      .where('seat_label', '=', '3A')
      .execute();
    await holdExpiration.sweepExpiredHolds();

    // Passenger Beta immediately books and pays for seat 3A!
    const bookingB = await holdAndBook(passengerBToken, ['3A']);
    const payB = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${passengerBToken}`)
        .send({ bookingId: bookingB.id })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    jest.spyOn(chapaClient, 'verifyTransaction').mockResolvedValueOnce({
      status: 'success',
      txRef: payB.txRef,
      gatewayReference: `GW-BETA-${payB.txRef}`,
      amountEtb: 950,
      currency: 'ETB',
    });
    const betaRaw = JSON.stringify({
      event: 'charge.success',
      tx_ref: payB.txRef,
      status: 'success',
    });
    await request(server)
      .post('/api/v1/webhooks/chapa')
      .set('Content-Type', 'application/json')
      .set('x-chapa-signature', signWebhookRawBody(betaRaw))
      .send(betaRaw)
      .expect(200);

    // Late verified Chapa webhook now arrives for Passenger Alpha's expired booking on seat 3A
    const verifyLateSpy = jest
      .spyOn(chapaClient, 'verifyTransaction')
      .mockResolvedValue({
        status: 'success',
        txRef: payLateA.txRef,
        gatewayReference: `GW-LATE-${payLateA.txRef}`,
        amountEtb: 950,
        currency: 'ETB',
      });
    verifyLateSpy.mockClear();

    const lateRaw = JSON.stringify({
      event: 'charge.success',
      tx_ref: payLateA.txRef,
      status: 'success',
    });
    const lateSig = signWebhookRawBody(lateRaw);

    const lateRes1 = (
      await request(server)
        .post('/api/v1/webhooks/chapa')
        .set('Content-Type', 'application/json')
        .set('x-chapa-signature', lateSig)
        .send(lateRaw)
        .expect(200)
    ).body as ChapaWebhookAckDto;
    expect(lateRes1).toEqual({ received: true, idempotent: false });

    // Duplicate replay does not create extra refund rows
    const lateRes2 = (
      await request(server)
        .post('/api/v1/webhooks/chapa')
        .set('Content-Type', 'application/json')
        .set('x-chapa-signature', lateSig)
        .send(lateRaw)
        .expect(200)
    ).body as ChapaWebhookAckDto;
    expect(lateRes2).toEqual({ received: true, idempotent: true });
    expect(verifyLateSpy).toHaveBeenCalledTimes(1);

    // Verify Passenger Beta's booking & ticket on 3A were NEVER touched (BR-033)
    const seat3A = await dbService.db
      .selectFrom('trip_seat_inventory')
      .select(['status', 'seat_hold_id'])
      .where('trip_id', '=', tripId)
      .where('seat_label', '=', '3A')
      .executeTakeFirstOrThrow();
    expect(seat3A.status).toBe('BOOKED');

    const betaTickets = await dbService.db
      .selectFrom('electronic_tickets')
      .select('status')
      .where('booking_id', '=', bookingB.id)
      .execute();
    expect(betaTickets).toHaveLength(1);
    expect(betaTickets[0]?.status).toBe('ACTIVE');

    // Verify Passenger Alpha stays EXPIRED with zero tickets, RECONCILIATION_REQUIRED, and 1x 100% PENDING refund
    const [alphaStatus, alphaTickets, refunds, reconcilAudit, adminInbox] =
      await Promise.all([
        request(server)
          .get(`/api/v1/payments/${payLateA.txRef}/status`)
          .set('Authorization', `Bearer ${passengerAToken}`)
          .expect(200),
        dbService.db
          .selectFrom('electronic_tickets')
          .select('id')
          .where('booking_id', '=', lateBookingA.id)
          .execute(),
        dbService.db
          .selectFrom('refund_transactions')
          .select(['amount_etb', 'refund_percent', 'status'])
          .where('booking_id', '=', lateBookingA.id)
          .execute(),
        dbService.db
          .selectFrom('audit_logs')
          .select('action_type')
          .where('target_entity_id', '=', payLateA.paymentId)
          .where('action_type', '=', 'PAYMENT_RECONCILIATION_REQUIRED')
          .executeTakeFirst(),
        request(server)
          .get('/api/v1/notifications')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
      ]);

    const lateStatusDto = alphaStatus.body as PaymentStatusResponseDto;
    expect(lateStatusDto.paymentStatus).toBe('RECONCILIATION_REQUIRED');
    expect(lateStatusDto.bookingStatus).toBe('EXPIRED');
    expect(alphaTickets).toHaveLength(0);
    expect(refunds).toHaveLength(1);
    expect(Number(refunds[0]?.amount_etb)).toBe(950);
    expect(refunds[0]?.refund_percent).toBe(100);
    expect(refunds[0]?.status).toBe('PENDING');
    expect(reconcilAudit?.action_type).toBe('PAYMENT_RECONCILIATION_REQUIRED');

    const adminNotifs = (adminInbox.body as { data: NotificationItemDto[] })
      .data;
    expect(
      adminNotifs.some((n) => n.eventType === 'RECONCILIATION_REQUIRED'),
    ).toBe(true);
    expect(passengerBId).toBeDefined();
  });
});
