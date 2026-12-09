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
import type { AuditLogEntryDto } from '../src/modules/admin/dto/admin-audit.dto';
import type {
  AdminDashboardOverviewDto,
  AdminPassengerProfileDto,
  AdminTransactionRecordDto,
  AdminUserAccountDto,
} from '../src/modules/admin/dto/admin-governance.dto';
import type { PlatformPoliciesDto } from '../src/modules/admin/dto/admin-policies.dto';
import type { AuthTokenResponseDto } from '../src/modules/auth/dto/auth.dto';
import { AuthMailService } from '../src/modules/auth/services/auth-mail.service';
import { PasswordHashService } from '../src/modules/auth/services/password-hash.service';
import type { BookingDetailDto } from '../src/modules/bookings/dto/bookings.dto';
import type { BusDto } from '../src/modules/buses/dto/buses.dto';
import type { SeatHoldResponseDto } from '../src/modules/holds/dto/holds.dto';
import { HoldExpirationService } from '../src/modules/holds/hold-expiration.service';
import type { LocationDto } from '../src/modules/locations/dto/locations.dto';
import { NotificationQueueService } from '../src/modules/notifications/notification-queue.service';
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import { ChapaClientService } from '../src/modules/payments/chapa-client.service';
import type { InitiatePaymentResponseDto } from '../src/modules/payments/dto/payments.dto';
import type { CancelBookingResponseDto } from '../src/modules/refunds/dto/refunds.dto';
import type { RefundRecordDto } from '../src/modules/refunds/utils/refund.mapper';
import type { FinancialReportSummaryDto } from '../src/modules/reports/dto/reports.dto';
import type { DirectRouteDto } from '../src/modules/routes/dto/routes.dto';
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
    cells.push({ rowNumber: row, columnNumber: 2, cellType: 'AISLE' });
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

describe('Slice 7: Tiered Cancellation, Refunds, Reports (CSV/PDF) & Admin Governance (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let chapaClient: ChapaClientService;
  let notificationQueue: NotificationQueueService;
  let holdExpiration: HoldExpirationService;
  let webhookSecret: string;

  let adminId: string;
  let adminToken: string;
  let adminRefreshToken: string;
  let operatorAId: string;
  let managerAToken: string;
  let operatorBId: string;
  let managerBToken: string;
  let passengerAId: string;
  let passengerAToken: string;
  let passengerARefresh: string;
  let passengerBToken: string;

  let routeAId: string;
  let trip72hId: string;
  let trip36hId: string;
  let trip12hId: string;

  function signWebhookRawBody(rawJson: string): string {
    return createHmac('sha256', webhookSecret).update(rawJson).digest('hex');
  }

  async function createAndConfirmBooking(params: {
    tripId: string;
    passengerToken: string;
    seatLabels: string[];
    travelers: Array<{ fullName: string; phone: string }>;
  }): Promise<{
    booking: BookingDetailDto;
    paymentId: string;
    txRef: string;
  }> {
    const server = app.getHttpServer() as App;
    const hold = (
      await request(server)
        .post(`/api/v1/trips/${params.tripId}/holds`)
        .set('Authorization', `Bearer ${params.passengerToken}`)
        .send({
          seatLabels: params.seatLabels,
        })
        .expect(201)
    ).body as SeatHoldResponseDto;

    const booking = (
      await request(server)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${params.passengerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          holdId: hold.holdId,
          travelers: params.travelers.map((traveler, index) => ({
            seatLabel: params.seatLabels[index]!,
            fullName: traveler.fullName,
            phone: traveler.phone,
          })),
        })
        .expect(201)
    ).body as BookingDetailDto;

    jest
      .spyOn(chapaClient, 'initializeTransaction')
      .mockResolvedValueOnce({ checkoutUrl: 'https://checkout.chapa.co/test' });

    const paymentInit = (
      await request(server)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${params.passengerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({ bookingId: booking.id })
        .expect(201)
    ).body as InitiatePaymentResponseDto;

    jest.spyOn(chapaClient, 'verifyTransaction').mockResolvedValueOnce({
      status: 'success',
      txRef: paymentInit.txRef,
      gatewayReference: `CHAPA-S7-${randomUUID().slice(0, 8)}`,
      amountEtb: paymentInit.amountEtb,
      currency: 'ETB',
    });

    const webhookBody = JSON.stringify({
      tx_ref: paymentInit.txRef,
      status: 'success',
      reference: `CHAPA-S7-${randomUUID().slice(0, 8)}`,
    });

    await request(server)
      .post('/api/v1/webhooks/chapa')
      .set('x-chapa-signature', signWebhookRawBody(webhookBody))
      .set('Content-Type', 'application/json')
      .send(webhookBody)
      .expect(200);

    const confirmed = (
      await request(server)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${params.passengerToken}`)
        .expect(200)
    ).body as BookingDetailDto;

    return {
      booking: confirmed,
      paymentId: paymentInit.paymentId,
      txRef: paymentInit.txRef,
    };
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
    notificationQueue = moduleRef.get(NotificationQueueService);
    await notificationQueue.onModuleDestroy();
    holdExpiration = moduleRef.get(HoldExpirationService);
    await holdExpiration.onModuleDestroy();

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

    const server = app.getHttpServer() as App;
    const tag = randomUUID().slice(0, 6);
    const passHash = await passwordHashService.hash('TestPass#2026');

    const adminEmail = `s7-admin-${tag}@bte.test`;
    const adminRow = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: `Slice 7 Admin ${tag}`,
        email: adminEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'SYSTEM_ADMIN',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    adminId = adminRow.id;

    const adminAuth = (
      await request(server)
        .post('/api/v1/auth/login')
        .send({ identifier: adminEmail, password: 'TestPass#2026' })
        .expect(200)
    ).body as AuthTokenResponseDto;
    adminToken = adminAuth.accessToken;
    adminRefreshToken = adminAuth.refreshToken;

    const pAEmail = `s7-pax-a-${tag}@bte.test`;
    const paxA = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: `Abebe S7 ${tag}`,
        email: pAEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    passengerAId = paxA.id;
    await dbService.db
      .insertInto('passenger_profiles')
      .values({ user_id: passengerAId })
      .execute();

    const pAAuth = (
      await request(server)
        .post('/api/v1/auth/login')
        .send({ identifier: pAEmail, password: 'TestPass#2026' })
        .expect(200)
    ).body as AuthTokenResponseDto;
    passengerAToken = pAAuth.accessToken;
    passengerARefresh = pAAuth.refreshToken;

    const pBEmail = `s7-pax-b-${tag}@bte.test`;
    const paxB = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: `Kebede S7 ${tag}`,
        email: pBEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await dbService.db
      .insertInto('passenger_profiles')
      .values({ user_id: paxB.id })
      .execute();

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
          nameEn: `Addis S7 ${tag}`,
          nameAm: `አዲስ S7 ${tag}`,
          region: 'Addis Ababa',
          terminalNameEn: `Lamberet S7 ${tag}`,
          terminalNameAm: `ላምበረት S7 ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const dest = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Hawassa S7 ${tag}`,
          nameAm: `ሀዋሳ S7 ${tag}`,
          region: 'Sidama',
          terminalNameEn: `Hawassa Main S7 ${tag}`,
          terminalNameAm: `ሀዋሳ ዋና S7 ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const setupOperator = async (suffix: string) => {
      const mgrEmail = `s7-mgr-${suffix}-${tag}@bte.test`;
      const op = (
        await request(server)
          .post('/api/v1/operators/register')
          .send({
            legalName: `Slice7 Bus ${suffix} ${tag}`,
            licenseNumber: `LIC-S7-${suffix}-${tag}`,
            contactEmail: `op-s7-${suffix}-${tag}@bte.test`,
            contactPhone: randomMobile(),
            managerFullName: `Manager ${suffix}`,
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

      const token = (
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
          .set('Authorization', `Bearer ${token}`)
          .send({
            plateNumber: `ET-S7-${suffix}-${tag.toUpperCase()}`,
            model: 'Yutong 2026',
            busClass: 'STANDARD',
            seatCapacity: 12,
          })
          .expect(201)
      ).body as BusDto;

      await request(server)
        .put(`/api/v1/operator/buses/${bus.id}/seat-layout`)
        .set('Authorization', `Bearer ${token}`)
        .send(buildTwelveSeatLayout())
        .expect(200);

      const route = (
        await request(server)
          .post('/api/v1/operator/routes')
          .set('Authorization', `Bearer ${token}`)
          .send({
            originLocationId: origin.id,
            destinationLocationId: dest.id,
            distanceKm: 275,
            estimatedDurationMinutes: 240,
          })
          .expect(201)
      ).body as DirectRouteDto;

      return { operatorId: op.id, token, busId: bus.id, routeId: route.id };
    };

    const opA = await setupOperator('A');
    const opB = await setupOperator('B');
    operatorAId = opA.operatorId;
    managerAToken = opA.token;
    operatorBId = opB.operatorId;
    managerBToken = opB.token;
    routeAId = opA.routeId;

    const now = Date.now();
    const createTripAtOffset = async (hoursFromNow: number): Promise<string> => {
      const dep = new Date(now + hoursFromNow * 60 * 60 * 1000);
      const arr = new Date(dep.getTime() + 4 * 60 * 60 * 1000);
      const trip = (
        await request(server)
          .post('/api/v1/operator/trips')
          .set('Authorization', `Bearer ${managerAToken}`)
          .send({
            routeId: opA.routeId,
            busId: opA.busId,
            departureTimeUtc: dep.toISOString(),
            estimatedArrivalTimeUtc: arr.toISOString(),
            baseFareEtb: 500,
            publishImmediately: true,
          })
          .expect(201)
      ).body as TripSummaryDto;
      return trip.id;
    };

    trip72hId = await createTripAtOffset(72);
    trip36hId = await createTripAtOffset(36);
    trip12hId = await createTripAtOffset(12);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await notificationQueue?.onModuleDestroy();
    await holdExpiration?.onModuleDestroy();
    await app?.close();
  });

  it('enforces full-booking tiered refunds (>=48h 100%, 24-48h 80%, <24h blocked, USED blocked), idempotency, trigger order & ceiling (`BR-049`)', async () => {
    const server = app.getHttpServer() as App;

    // 1. >= 48h cancellation -> 100% refund (2 seats * 500 = 1000 ETB), idempotent replay, seats freed
    const b72 = await createAndConfirmBooking({
      tripId: trip72hId,
      passengerToken: passengerAToken,
      seatLabels: ['1A', '1B'],
      travelers: [
        { fullName: '=CMD("evil")', phone: '+251911223344' },
        { fullName: 'Mekdes Beta', phone: '+251922334455' },
      ],
    });

    // Foreign passenger cannot cancel or view refunds
    await request(server)
      .post(`/api/v1/bookings/${b72.booking.id}/cancel`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .send({ reason: 'Unauthorized attempt' })
      .expect(403);

    await request(server)
      .get(`/api/v1/bookings/${b72.booking.id}/refunds`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    const cancelKey = randomUUID();
    const cancel72Res = (
      await request(server)
        .post(`/api/v1/bookings/${b72.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .set('Idempotency-Key', cancelKey)
        .send({ reason: 'Plans changed' })
        .expect(200)
    ).body as CancelBookingResponseDto;

    expect(cancel72Res.bookingStatus).toBe('CANCELLED');
    expect(cancel72Res.refund?.refundPercentage).toBe(100);
    expect(cancel72Res.refund?.refundAmountEtb).toBe(1000);
    expect(cancel72Res.refund?.status).toBe('PENDING');

    // Idempotent replay returns exact same refund record without creating another row
    const replayRes = (
      await request(server)
        .post(`/api/v1/bookings/${b72.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .set('Idempotency-Key', cancelKey)
        .send({ reason: 'Plans changed' })
        .expect(200)
    ).body as CancelBookingResponseDto;
    expect(replayRes.refund?.id).toBe(cancel72Res.refund?.id);

    const refundsList = (
      await request(server)
        .get(`/api/v1/bookings/${b72.booking.id}/refunds`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as { data: RefundRecordDto[] };
    expect(refundsList.data).toHaveLength(1);

    // Verify tickets cancelled & seats restored to AVAILABLE
    const seatRows = await dbService.db
      .selectFrom('trip_seat_inventory')
      .select(['seat_label', 'status'])
      .where('trip_id', '=', trip72hId)
      .where('seat_label', 'in', ['1A', '1B'])
      .execute();
    expect(seatRows.every((row) => row.status === 'AVAILABLE')).toBe(true);

    const ticketRows = await dbService.db
      .selectFrom('electronic_tickets')
      .select('status')
      .where('booking_id', '=', b72.booking.id)
      .execute();
    expect(ticketRows).toHaveLength(2);
    expect(ticketRows.every((row) => row.status === 'CANCELLED')).toBe(true);

    // 2. 24-48h cancellation -> 80% refund (1 seat * 500 = 400 ETB)
    const b36 = await createAndConfirmBooking({
      tripId: trip36hId,
      passengerToken: passengerAToken,
      seatLabels: ['1A'],
      travelers: [{ fullName: 'Hanna Bekele', phone: '+251933445566' }],
    });

    const cancel36Res = (
      await request(server)
        .post(`/api/v1/bookings/${b36.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ reason: 'Schedule conflict' })
        .expect(200)
    ).body as CancelBookingResponseDto;

    expect(cancel36Res.refund?.refundPercentage).toBe(80);
    expect(cancel36Res.refund?.refundAmountEtb).toBe(400);

    // 3. < 24h cancellation -> 400 CANCELLATION_WINDOW_EXPIRED
    const b12 = await createAndConfirmBooking({
      tripId: trip12hId,
      passengerToken: passengerAToken,
      seatLabels: ['1A'],
      travelers: [{ fullName: 'Late Traveler', phone: '+251944556677' }],
    });

    const err12 = (
      await request(server)
        .post(`/api/v1/bookings/${b12.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ reason: 'Too late' })
        .expect(400)
    ).body as ErrorResponseBody;
    expect(err12.error.code).toBe('CANCELLATION_WINDOW_EXPIRED');

    // 4. Already boarded (`USED`) ticket -> 409 TICKET_ALREADY_USED
    const b72Second = await createAndConfirmBooking({
      tripId: trip72hId,
      passengerToken: passengerAToken,
      seatLabels: ['2A'],
      travelers: [{ fullName: 'Boarded Pax', phone: '+251955667788' }],
    });
    await dbService.db
      .updateTable('electronic_tickets')
      .set({ status: 'USED' })
      .where('booking_id', '=', b72Second.booking.id)
      .execute();

    const usedErr = (
      await request(server)
        .post(`/api/v1/bookings/${b72Second.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ reason: 'Boarded try' })
        .expect(409)
    ).body as ErrorResponseBody;
    expect(usedErr.error.code).toBe('TICKET_ALREADY_USED');

    // Confirm another active booking with formula-like passenger name on trip72h for manifest export test
    await createAndConfirmBooking({
      tripId: trip72hId,
      passengerToken: passengerAToken,
      seatLabels: ['3A'],
      travelers: [{ fullName: '=CMD("export")', phone: '+251966778899' }],
    });

    // 5. Admin completes 80% refund -> payment becomes PARTIALLY_REFUNDED
    const sharedRef = `DISB-${randomUUID().slice(0, 8)}`;
    const completed80 = (
      await request(server)
        .post(`/api/v1/admin/refunds/${cancel36Res.refund!.id}/complete`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          disbursementReference: sharedRef,
          note: 'Settled 80% via Telebirr',
        })
        .expect(200)
    ).body as RefundRecordDto;
    expect(completed80.status).toBe('COMPLETED');
    expect(completed80.providerReference).toBe(sharedRef);

    const payment36 = await dbService.db
      .selectFrom('payment_transactions')
      .select('status')
      .where('id', '=', b36.paymentId)
      .executeTakeFirstOrThrow();
    expect(payment36.status).toBe('PARTIALLY_REFUNDED');

    // Duplicate disbursementReference blocked cleanly (409)
    const dupErr = (
      await request(server)
        .post(`/api/v1/admin/refunds/${cancel72Res.refund!.id}/complete`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ disbursementReference: sharedRef })
        .expect(409)
    ).body as ErrorResponseBody;
    expect(dupErr.error.code).toBe('DUPLICATE_REFUND_REFERENCE');

    // Complete 100% refund -> payment becomes REFUNDED
    const ref100 = `DISB-${randomUUID().slice(0, 8)}`;
    await request(server)
      .post(`/api/v1/admin/refunds/${cancel72Res.refund!.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ disbursementReference: ref100 })
      .expect(200);

    const payment72 = await dbService.db
      .selectFrom('payment_transactions')
      .select('status')
      .where('id', '=', b72.paymentId)
      .executeTakeFirstOrThrow();
    expect(payment72.status).toBe('REFUNDED');

    // Completing already COMPLETED refund blocked
    await request(server)
      .post(`/api/v1/admin/refunds/${cancel72Res.refund!.id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ disbursementReference: `DISB-EXTRA-${randomUUID().slice(0, 6)}` })
      .expect(409);

    // Over-refund database trigger protection (`BR-049`)
    await expect(
      dbService.db
        .insertInto('refund_transactions')
        .values({
          payment_id: b36.paymentId,
          booking_id: b36.booking.id,
          operator_id: operatorAId,
          amount_etb: '200.00',
          refund_percent: 100,
          reason: 'Over-refund test',
          status: 'PENDING',
        })
        .execute(),
    ).rejects.toThrow();

    // 6. Dynamic partialRefundPercent (75%) via PATCH /admin/policies works smoothly with 0005 migration
    const patchedPolicy = (
      await request(server)
        .patch('/api/v1/admin/policies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ partialRefundPercent: 75 })
        .expect(200)
    ).body as PlatformPoliciesDto;
    expect(patchedPolicy.partialRefundPercent).toBe(75);

    const b36Dyn = await createAndConfirmBooking({
      tripId: trip36hId,
      passengerToken: passengerAToken,
      seatLabels: ['2A'],
      travelers: [{ fullName: 'Dynamic Policy Pax', phone: '+251977889900' }],
    });
    const cancelDyn = (
      await request(server)
        .post(`/api/v1/bookings/${b36Dyn.booking.id}/cancel`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ reason: 'Testing 75% tier' })
        .expect(200)
    ).body as CancelBookingResponseDto;
    expect(cancelDyn.refund?.refundPercentage).toBe(75);
    expect(cancelDyn.refund?.refundAmountEtb).toBe(375);

    // Restore default partialRefundPercent=80 and verify invalid bounds fail
    await request(server)
      .patch('/api/v1/admin/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullRefundHours: 12, cancellationDeadlineHours: 24 })
      .expect(400);

    await request(server)
      .patch('/api/v1/admin/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ partialRefundPercent: 80 })
      .expect(200);
  });

  it('computes accurate tenant-isolated financial reports, CSV formula protection, valid %PDF-1.4 exports & admin governance', async () => {
    const server = app.getHttpServer() as App;
    const todayEat = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
    }).format(new Date());

    // 1. Operator financial report summary (`BR-071`)
    const opSummary = (
      await request(server)
        .get('/api/v1/operator/reports/summary')
        .set('Authorization', `Bearer ${managerAToken}`)
        .query({ fromDate: todayEat, toDate: todayEat })
        .expect(200)
    ).body as FinancialReportSummaryDto;

    // Settled bookings in test 1: 1000 + 500 + 500 + 500 + 500 + 500 = 3500 ETB; completed refunds: 400 + 1000 = 1400 ETB
    expect(opSummary.grossRevenueEtb).toBe(3500);
    expect(opSummary.completedRefundsEtb).toBe(1400);
    expect(opSummary.netRevenueEtb).toBe(2100);
    expect(opSummary.totalBookings).toBe(6);
    expect(opSummary.confirmedBookings).toBe(3);
    expect(opSummary.cancelledBookings).toBe(3);
    expect(opSummary.averageOccupancyPercent).toBeGreaterThan(0);

    // Cross-tenant routeId / tripId isolation (`BR-072`) -> 404
    await request(server)
      .get('/api/v1/operator/reports/summary')
      .set('Authorization', `Bearer ${managerBToken}`)
      .query({ fromDate: todayEat, toDate: todayEat, routeId: routeAId })
      .expect(404);

    await request(server)
      .get('/api/v1/operator/reports/export')
      .set('Authorization', `Bearer ${managerBToken}`)
      .query({
        reportType: 'TRIP_MANIFEST',
        format: 'csv',
        tripId: trip72hId,
      })
      .expect(404);

    // 2. CSV & PDF exports
    const revCsv = await request(server)
      .get('/api/v1/operator/reports/export')
      .set('Authorization', `Bearer ${managerAToken}`)
      .query({
        reportType: 'REVENUE_SUMMARY',
        format: 'csv',
        fromDate: todayEat,
        toDate: todayEat,
      })
      .expect(200);
    expect(revCsv.headers['content-type']).toContain('text/csv');
    expect(revCsv.text).toContain('3500.00,1400.00,2100.00');

    const manifestCsv = await request(server)
      .get('/api/v1/operator/reports/export')
      .set('Authorization', `Bearer ${managerAToken}`)
      .query({
        reportType: 'TRIP_MANIFEST',
        format: 'csv',
        tripId: trip72hId,
      })
      .expect(200);
    expect(manifestCsv.text).toContain("'=CMD(\"\"export\"\")");

    const revPdf = await request(server)
      .get('/api/v1/operator/reports/export')
      .set('Authorization', `Bearer ${managerAToken}`)
      .query({
        reportType: 'REVENUE_SUMMARY',
        format: 'pdf',
        fromDate: todayEat,
        toDate: todayEat,
      })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(revPdf.headers['content-type']).toContain('application/pdf');
    const pdfBuf = revPdf.body as Buffer;
    expect(pdfBuf.toString('utf8').startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfBuf.toString('utf8').endsWith('%%EOF\n')).toBe(true);

    // Platform report matches Operator A + zero revenue for empty Operator B
    const platformOpB = (
      await request(server)
        .get('/api/v1/admin/reports/platform')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ fromDate: todayEat, toDate: todayEat, operatorId: operatorBId })
        .expect(200)
    ).body as FinancialReportSummaryDto;
    expect(platformOpB.netRevenueEtb).toBe(0);

    // 3. Admin Dashboard Overview & Transactions
    const overview = (
      await request(server)
        .get('/api/v1/admin/dashboard/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200)
    ).body as AdminDashboardOverviewDto;
    expect(overview.activeOperators).toBeGreaterThanOrEqual(2);

    const txMonitor = (
      await request(server)
        .get('/api/v1/admin/transactions')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ operatorId: operatorAId })
        .expect(200)
    ).body as { data: AdminTransactionRecordDto[]; pagination: PaginationMeta };
    expect(txMonitor.data.length).toBeGreaterThanOrEqual(6);
    expect(txMonitor.data.some((row) => row.refunds.length > 0)).toBe(true);

    // 4. Passenger Search, Suspend (revokes refresh tokens), Reactivate
    const paxList = (
      await request(server)
        .get('/api/v1/admin/passengers')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ query: 'Abebe S7' })
        .expect(200)
    ).body as { data: AdminPassengerProfileDto[]; pagination: PaginationMeta };
    expect(paxList.data.some((p) => p.id === passengerAId)).toBe(true);

    const suspendedPax = (
      await request(server)
        .patch(`/api/v1/admin/passengers/${passengerAId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'SUSPENDED', reason: 'Abusive dispute investigation' })
        .expect(200)
    ).body as AdminPassengerProfileDto;
    expect(suspendedPax.status).toBe('SUSPENDED');

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: passengerARefresh })
      .expect(401);

    await request(server)
      .patch(`/api/v1/admin/passengers/${passengerAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE', reason: 'Dispute resolved cleanly' })
      .expect(200);

    // 5. System Admin Management + Anti-Lockout Self-Deactivation Block
    const createdAdmin = (
      await request(server)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Peer Admin S7',
          email: `s7-peer-admin-${randomUUID().slice(0, 6)}@bte.test`,
          phone: randomMobile(),
          password: 'PeerAdmin#2026',
        })
        .expect(201)
    ).body as AdminUserAccountDto;
    expect(createdAdmin.operatorId).toBeNull();
    expect(createdAdmin.status).toBe('ACTIVE');

    await request(server)
      .patch(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' })
      .expect(409);

    const deactivatedPeer = (
      await request(server)
        .patch(`/api/v1/admin/users/${createdAdmin.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'INACTIVE' })
        .expect(200)
    ).body as AdminUserAccountDto;
    expect(deactivatedPeer.status).toBe('INACTIVE');

    // Keep adminToken alive sanity check
    expect(adminRefreshToken.length).toBeGreaterThan(10);

    // 6. Immutable Audit Log Querying & Zero Mutation Guarantee (`FR-102`)
    const auditLogs = (
      await request(server)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ actionType: 'REFUND_COMPLETED', operatorId: operatorAId })
        .expect(200)
    ).body as { data: AuditLogEntryDto[]; pagination: PaginationMeta };
    expect(auditLogs.data.length).toBeGreaterThanOrEqual(2);

    // Zero DELETE/PATCH endpoints exist on audit-logs
    await request(server)
      .delete(`/api/v1/admin/audit-logs/${auditLogs.data[0]!.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Even direct DB deletion is blocked by trg_audit_logs_immutable
    await expect(
      dbService.db
        .deleteFrom('audit_logs')
        .where('id', '=', auditLogs.data[0]!.id)
        .execute(),
    ).rejects.toThrow(/append-only/i);
  });
});
