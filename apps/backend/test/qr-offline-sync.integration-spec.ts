import { createHmac, randomInt, randomUUID, verify } from 'node:crypto';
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
import type { LocationDto } from '../src/modules/locations/dto/locations.dto';
import { NotificationQueueService } from '../src/modules/notifications/notification-queue.service';
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import { ChapaClientService } from '../src/modules/payments/chapa-client.service';
import type { InitiatePaymentResponseDto } from '../src/modules/payments/dto/payments.dto';
import type { DirectRouteDto } from '../src/modules/routes/dto/routes.dto';
import type { StaffAccountDto } from '../src/modules/staff/dto/staff.dto';
import type { ElectronicTicketDto } from '../src/modules/tickets/dto/tickets.dto';
import type { TripSummaryDto } from '../src/modules/trips/dto/trips.dto';
import type {
  OfflineSyncBatchResponseDto,
  OfflineTripPackageDto,
  SyncConflictRecordDto,
  VerifyTicketResponseDto,
} from '../src/modules/verification/dto/verification.dto';

function randomMobile(): string {
  return `+2519${String(randomInt(10_000_000, 99_999_999))}`;
}

function buildTenSeatLayout(): {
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

  for (let i = 1; i <= 5; i += 1) {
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

  return { rows: 6, columns: 3, cells };
}

describe('QR Online Verification, Offline Manifest Packages, 10x Sync Replay & Conflict Resolution (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let chapaClient: ChapaClientService;
  let rateLimitService: AuthRateLimitService;
  let webhookSecret: string;

  let adminToken: string;
  let passengerToken: string;

  let opAId: string;
  let mgrAToken: string;
  let staffA1Token: string;
  let staffA2UnassignedToken: string;
  let tripA1Id: string;
  let tripA2Id: string;

  let mgrBToken: string;
  let staffB1Token: string;
  let tripB1Id: string;

  let tripA1Tickets: ElectronicTicketDto[] = [];
  let tripA2Ticket: ElectronicTicketDto;
  let tripB1Ticket: ElectronicTicketDto;
  let cancelledTicket!: ElectronicTicketDto;
  let expiredTicket!: ElectronicTicketDto;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.listen(0);

    dbService = moduleRef.get(DatabaseService);
    chapaClient = moduleRef.get(ChapaClientService);
    rateLimitService = moduleRef.get(AuthRateLimitService);
    const notificationQueue = moduleRef.get(NotificationQueueService);
    await notificationQueue.onModuleDestroy();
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
    const passHash = await passwordHashService.hash('TestPass#2026');
    const adminEmail = `s6-admin-${tag}@bte.test`;
    const paxEmail = `s6-pax-${tag}@bte.test`;

    await dbService.db
      .insertInto('users')
      .values([
        {
          operator_id: null,
          full_name: 'Slice 6 Admin',
          email: adminEmail,
          phone_number: randomMobile(),
          password_hash: passHash,
          role: 'SYSTEM_ADMIN',
          status: 'ACTIVE',
          preferred_language: 'en',
        },
        {
          operator_id: null,
          full_name: 'Slice 6 Passenger',
          email: paxEmail,
          phone_number: randomMobile(),
          password_hash: passHash,
          role: 'PASSENGER',
          status: 'ACTIVE',
          preferred_language: 'en',
        },
      ])
      .execute();

    const server = app.getHttpServer() as App;
    adminToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: adminEmail, password: 'TestPass#2026' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    passengerToken = (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifier: paxEmail, password: 'TestPass#2026' })
          .expect(200)
      ).body as AuthTokenResponseDto
    ).accessToken;

    const origin = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Addis S6 ${tag}`,
          nameAm: `አዲስ S6 ${tag}`,
          region: 'Addis Ababa',
          terminalNameEn: `Kality ${tag}`,
          terminalNameAm: `ቃሊቲ ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const dest = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Arba Minch ${tag}`,
          nameAm: `አርባ ምንጭ ${tag}`,
          region: 'South',
          terminalNameEn: `Arba Minch Terminal ${tag}`,
          terminalNameAm: `አርባ ምንጭ መናኸሪያ ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    async function setupOperator(label: string) {
      const mgrEmail = `s6-mgr-${label}-${tag}@bte.test`;
      const op = (
        await request(server)
          .post('/api/v1/operators/register')
          .send({
            legalName: `Operator S6 ${label} ${tag}`,
            licenseNumber: `LIC-S6-${label}-${tag}`,
            contactEmail: `op-${label}-${tag}@bte.test`,
            contactPhone: '0115519000',
            managerFullName: `Mgr ${label}`,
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

      const mgrToken = (
        (
          await request(server)
            .post('/api/v1/auth/login')
            .send({ identifier: mgrEmail, password: 'ManagerPass#1' })
            .expect(200)
        ).body as AuthTokenResponseDto
      ).accessToken;

      const route = (
        await request(server)
          .post('/api/v1/operator/routes')
          .set('Authorization', `Bearer ${mgrToken}`)
          .send({
            originLocationId: origin.id,
            destinationLocationId: dest.id,
            estimatedDurationMinutes: 420,
            distanceKm: 500,
          })
          .expect(201)
      ).body as DirectRouteDto;

      const bus = (
        await request(server)
          .post('/api/v1/operator/buses')
          .set('Authorization', `Bearer ${mgrToken}`)
          .send({
            plateNumber: `ET-S6-${label}-${tag.toUpperCase()}`,
            model: 'Yutong 10S',
            busClass: 'STANDARD',
            seatCapacity: 10,
          })
          .expect(201)
      ).body as BusDto;

      await request(server)
        .put(`/api/v1/operator/buses/${bus.id}/seat-layout`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send(buildTenSeatLayout())
        .expect(200);

      return { op, mgrToken, route, bus };
    }

    const opA = await setupOperator('A');
    opAId = opA.op.id;
    mgrAToken = opA.mgrToken;

    const opB = await setupOperator('B');
    mgrBToken = opB.mgrToken;

    // Create Staff A1 (assigned), Staff A2 (unassigned), and Staff B1
    async function createAndLoginStaff(mgrTok: string, suffix: string) {
      const email = `staff-${suffix}-${tag}@bte.test`;
      const staffRes = (
        await request(server)
          .post('/api/v1/operator/staff')
          .set('Authorization', `Bearer ${mgrTok}`)
          .send({
            fullName: `Staff ${suffix}`,
            email,
            phone: randomMobile(),
            password: 'StaffPass#1',
          })
          .expect(201)
      ).body as StaffAccountDto;

      const token = (
        (
          await request(server)
            .post('/api/v1/auth/login')
            .send({ identifier: email, password: 'StaffPass#1' })
            .expect(200)
        ).body as AuthTokenResponseDto
      ).accessToken;

      return { id: staffRes.id, token };
    }

    const sA1 = await createAndLoginStaff(mgrAToken, 'A1');
    const sA2 = await createAndLoginStaff(mgrAToken, 'A2');
    const sB1 = await createAndLoginStaff(mgrBToken, 'B1');
    staffA1Token = sA1.token;
    staffA2UnassignedToken = sA2.token;
    staffB1Token = sB1.token;

    const dep1 = new Date(Date.now() + 72 * 3600_000);
    const dep2 = new Date(Date.now() + 96 * 3600_000);

    tripA1Id = (
      (
        await request(server)
          .post('/api/v1/operator/trips')
          .set('Authorization', `Bearer ${mgrAToken}`)
          .send({
            routeId: opA.route.id,
            busId: opA.bus.id,
            departureTimeUtc: dep1.toISOString(),
            baseFareEtb: 850,
            publishImmediately: true,
          })
          .expect(201)
      ).body as TripSummaryDto
    ).id;

    tripA2Id = (
      (
        await request(server)
          .post('/api/v1/operator/trips')
          .set('Authorization', `Bearer ${mgrAToken}`)
          .send({
            routeId: opA.route.id,
            busId: opA.bus.id,
            departureTimeUtc: dep2.toISOString(),
            baseFareEtb: 850,
            publishImmediately: true,
          })
          .expect(201)
      ).body as TripSummaryDto
    ).id;

    tripB1Id = (
      (
        await request(server)
          .post('/api/v1/operator/trips')
          .set('Authorization', `Bearer ${mgrBToken}`)
          .send({
            routeId: opB.route.id,
            busId: opB.bus.id,
            departureTimeUtc: dep1.toISOString(),
            baseFareEtb: 900,
            publishImmediately: true,
          })
          .expect(201)
      ).body as TripSummaryDto
    ).id;

    // Assign Staff A1 to A1 & A2, Staff B1 to B1; leave Staff A2 unassigned
    await request(server)
      .post(`/api/v1/operator/trips/${tripA1Id}/staff-assignments`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ staffId: sA1.id })
      .expect(201);
    await request(server)
      .post(`/api/v1/operator/trips/${tripA2Id}/staff-assignments`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ staffId: sA1.id })
      .expect(201);
    await request(server)
      .post(`/api/v1/operator/trips/${tripB1Id}/staff-assignments`)
      .set('Authorization', `Bearer ${mgrBToken}`)
      .send({ staffId: sB1.id })
      .expect(201);

    // Helper: purchase confirmed tickets on a trip cleanly via Chapa flow
    async function issueConfirmedTickets(
      targetTripId: string,
      seatLabels: string[],
      amountPerSeat: number,
    ): Promise<ElectronicTicketDto[]> {
      const hold = (
        await request(server)
          .post(`/api/v1/trips/${targetTripId}/holds`)
          .set('Authorization', `Bearer ${passengerToken}`)
          .send({ seatLabels })
          .expect(201)
      ).body as SeatHoldResponseDto;

      const booking = (
        await request(server)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${passengerToken}`)
          .send({
            holdId: hold.holdId,
            travelers: seatLabels.map((lbl, idx) => ({
              seatLabel: lbl,
              fullName: `Pax ${lbl}`,
              phone: `091120000${idx}`,
            })),
          })
          .expect(201)
      ).body as BookingDetailDto;

      jest.spyOn(chapaClient, 'initializeTransaction').mockResolvedValue({
        checkoutUrl: 'https://checkout.chapa.co/checkout/payment/test-s6',
      });

      const payment = (
        await request(server)
          .post('/api/v1/payments/initiate')
          .set('Authorization', `Bearer ${passengerToken}`)
          .send({ bookingId: booking.id })
          .expect(201)
      ).body as InitiatePaymentResponseDto;

      const totalEtb = amountPerSeat * seatLabels.length;
      jest.spyOn(chapaClient, 'verifyTransaction').mockResolvedValueOnce({
        status: 'success',
        txRef: payment.txRef,
        gatewayReference: `GW-S6-${payment.txRef}`,
        amountEtb: totalEtb,
        currency: 'ETB',
      });

      const raw = JSON.stringify({
        event: 'charge.success',
        tx_ref: payment.txRef,
        status: 'success',
      });
      const sig = createHmac('sha256', webhookSecret).update(raw).digest('hex');

      await request(server)
        .post('/api/v1/webhooks/chapa')
        .set('Content-Type', 'application/json')
        .set('x-chapa-signature', sig)
        .send(raw)
        .expect(200);

      const ticketRes = (
        await request(server)
          .get(`/api/v1/bookings/${booking.id}/tickets`)
          .set('Authorization', `Bearer ${passengerToken}`)
          .expect(200)
      ).body as { tickets: ElectronicTicketDto[] };

      return ticketRes.tickets;
    }

    // Main active ticket set on Trip A1: 1A, 1B, 2A, 2B
    tripA1Tickets = await issueConfirmedTickets(
      tripA1Id,
      ['1A', '1B', '2A', '2B'],
      850,
    );

    // Separate cancelled & expired tickets on Trip A1 to test BR-055 & CANCELLED_CONFLICT
    const cancelSet = await issueConfirmedTickets(tripA1Id, ['3A'], 850);
    cancelledTicket = cancelSet[0]!;
    await dbService.db
      .updateTable('electronic_tickets')
      .set({ status: 'CANCELLED' })
      .where('id', '=', cancelledTicket.id)
      .execute();

    const expiredSet = await issueConfirmedTickets(tripA1Id, ['3B'], 850);
    expiredTicket = expiredSet[0]!;
    await dbService.db
      .updateTable('electronic_tickets')
      .set({ status: 'EXPIRED' })
      .where('id', '=', expiredTicket.id)
      .execute();

    tripA2Ticket = (await issueConfirmedTickets(tripA2Id, ['1A'], 850))[0]!;
    tripB1Ticket = (await issueConfirmedTickets(tripB1Id, ['1A'], 900))[0]!;
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces staff trip assignments (FR-017, BR-056), online QR/manual verification, single-use USED locking (BR-054), and tenant-isolated WRONG_OPERATOR masking (BR-005)', async () => {
    const server = app.getHttpServer() as App;

    // 1. Assigned trips listing by role
    const a1Assigned = (
      await request(server)
        .get('/api/v1/verification/assigned-trips')
        .set('Authorization', `Bearer ${staffA1Token}`)
        .expect(200)
    ).body as { data: TripSummaryDto[] };
    expect(a1Assigned.data.map((t) => t.id)).toEqual(
      expect.arrayContaining([tripA1Id, tripA2Id]),
    );
    expect(a1Assigned.data.some((t) => t.id === tripB1Id)).toBe(false);

    const a2UnassignedList = (
      await request(server)
        .get('/api/v1/verification/assigned-trips')
        .set('Authorization', `Bearer ${staffA2UnassignedToken}`)
        .expect(200)
    ).body as { data: TripSummaryDto[] };
    expect(a2UnassignedList.data).toHaveLength(0);

    // Unassigned staff rejected (403 STAFF_NOT_ASSIGNED_TO_TRIP)
    const unassignedVerify = await request(server)
      .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
      .set('Authorization', `Bearer ${staffA2UnassignedToken}`)
      .send({ ticketId: tripA1Tickets[0]!.ticketId })
      .expect(403);
    expect((unassignedVerify.body as ErrorResponseBody).error.code).toBe(
      'STAFF_NOT_ASSIGNED_TO_TRIP',
    );

    // Cross-operator staff verification blocked before ticket lookup
    await request(server)
      .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
      .set('Authorization', `Bearer ${staffB1Token}`)
      .send({ ticketId: tripA1Tickets[0]!.ticketId })
      .expect(404);

    // 2. Valid online QR scan (`1A`) -> VALID -> atomic ACTIVE -> USED
    const t1A = tripA1Tickets[0]!;
    const scan1A = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ qrPayload: t1A.signedQrPayload })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(scan1A.valid).toBe(true);
    expect(scan1A.code).toBe('VALID');
    expect(scan1A.ticketId).toBe(t1A.ticketId);
    expect(scan1A.seatLabel).toBe('1A');
    expect(scan1A.originalUsedAtUtc).toBeNull();

    // 3. Re-scanning `1A` via manual Ticket ID -> ALREADY_USED with originalUsedAtUtc
    const rescan1A = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: t1A.ticketId })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(rescan1A.valid).toBe(false);
    expect(rescan1A.code).toBe('ALREADY_USED');
    expect(rescan1A.originalUsedAtUtc).not.toBeNull();

    // 4. Manual Ticket ID verification (`1B`) -> VALID
    const t1B = tripA1Tickets[1]!;
    const scan1B = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: t1B.ticketId })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(scan1B.valid).toBe(true);
    expect(scan1B.code).toBe('VALID');

    // 5. Tampered QR signature -> INVALID_SIGNATURE
    const tamperedQr = `${t1A.signedQrPayload.slice(0, -4)}AAAA`;
    const invalidSigRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ qrPayload: tamperedQr })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(invalidSigRes.valid).toBe(false);
    expect(invalidSigRes.code).toBe('INVALID_SIGNATURE');
    expect(invalidSigRes.ticketId).toBeNull();

    // 6. Wrong trip (`Trip A2` ticket scanned at `Trip A1`) -> WRONG_TRIP
    const wrongTripRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ qrPayload: tripA2Ticket.signedQrPayload })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(wrongTripRes.valid).toBe(false);
    expect(wrongTripRes.code).toBe('WRONG_TRIP');

    // 7. Cross-operator (`Trip B1` ticket scanned at `Trip A1`) -> WRONG_OPERATOR, zero foreign PII, nullable ticket_id log
    const wrongOpRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: tripB1Ticket.ticketId })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(wrongOpRes.valid).toBe(false);
    expect(wrongOpRes.code).toBe('WRONG_OPERATOR');
    expect(wrongOpRes.ticketId).toBeNull();
    expect(wrongOpRes.travelerName).toBeNull();
    expect(wrongOpRes.seatLabel).toBeNull();

    const wrongOpLog = await dbService.db
      .selectFrom('ticket_verification_logs')
      .select(['ticket_id', 'outcome', 'raw_ticket_code'])
      .where('trip_id', '=', tripA1Id)
      .where('outcome', '=', 'WRONG_OPERATOR')
      .executeTakeFirstOrThrow();
    expect(wrongOpLog.ticket_id).toBeNull();
    expect(wrongOpLog.raw_ticket_code).toBe(tripB1Ticket.ticketId);

    // 8. Cancelled, Expired & Non-existent ticket outcomes (`BR-055`)
    const cancelledRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: cancelledTicket.ticketId })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(cancelledRes.valid).toBe(false);
    expect(cancelledRes.code).toBe('CANCELLED');

    const expiredRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: expiredTicket.ticketId })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(expiredRes.valid).toBe(false);
    expect(expiredRes.code).toBe('EXPIRED');

    const notFoundRes = (
      await request(server)
        .post(`/api/v1/verification/trips/${tripA1Id}/verify`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send({ ticketId: 'TKT-000000-FFFFFF' })
        .expect(200)
    ).body as VerifyTicketResponseDto;
    expect(notFoundRes.valid).toBe(false);
    expect(notFoundRes.code).toBe('NOT_FOUND');
  });

  it('delivers privacy-minimized offline manifest package with Ed25519 public key only (NFR-004, NFR-033), executes 10x idempotent batch sync (NFR-012), preserves DUPLICATE/CANCELLED conflicts (NFR-031), and audits manager closure (OD-008)', async () => {
    const server = app.getHttpServer() as App;

    // 1. Download offline manifest package as assigned Staff A1
    const pkg = (
      await request(server)
        .get(`/api/v1/offline/trips/${tripA1Id}/package`)
        .set('Authorization', `Bearer ${staffA1Token}`)
        .expect(200)
    ).body as OfflineTripPackageDto;

    expect(pkg.tripId).toBe(tripA1Id);
    expect(pkg.operatorId).toBe(opAId);
    expect(pkg.publicKeyEd25519).toContain('BEGIN PUBLIC KEY');
    expect(pkg.publicKeyEd25519).not.toContain('PRIVATE KEY');
    expect(pkg.tickets.length).toBeGreaterThanOrEqual(6);

    // Strictly verify PII exclusion on downloaded manifest (`NFR-033`)
    for (const ticketItem of pkg.tickets) {
      expect(Object.keys(ticketItem).sort()).toEqual([
        'seatLabel',
        'status',
        'ticketId',
        'travelerName',
      ]);
    }

    // Verify downloaded public key validates ticket 2A offline (`SD-13`)
    const t2A = tripA1Tickets[2]!;
    const [rawPayload, rawSig] = t2A.signedQrPayload.split('.') as [
      string,
      string,
    ];
    expect(
      verify(
        null,
        Buffer.from(rawPayload, 'utf8'),
        pkg.publicKeyEd25519,
        Buffer.from(rawSig, 'base64url'),
      ),
    ).toBe(true);

    // Capture original `used_at_utc` for `1A` to assert zero silent overwrite (`NFR-031`)
    const t1A = tripA1Tickets[0]!;
    const original1ABefore = await dbService.db
      .selectFrom('electronic_tickets')
      .select(['status', 'used_at_utc'])
      .where('id', '=', t1A.id)
      .executeTakeFirstOrThrow();

    // 2. Construct mixed offline sync batch covering clean boarding (`2A`), DUPLICATE_CONFLICT (`1A`),
    // CANCELLED_CONFLICT (`3A`), local rejection (`2B`), and WRONG_OPERATOR (`tripB1Ticket`)
    const deviceId = randomUUID();
    const logClean2AUuid = randomUUID();
    const logDup1AUuid = randomUUID();
    const logCancel3AUuid = randomUUID();
    const logLocalRejectUuid = randomUUID();
    const logWrongOpUuid = randomUUID();
    const t2B = tripA1Tickets[3]!;

    const batchPayload = {
      deviceId,
      logs: [
        {
          clientLogUuid: logClean2AUuid,
          tripId: tripA1Id,
          ticketId: t2A.ticketId,
          outcome: 'VALID_OFFLINE',
          scannedAtUtc: new Date(Date.now() - 300_000).toISOString(),
        },
        {
          clientLogUuid: logDup1AUuid,
          tripId: tripA1Id,
          ticketId: t1A.ticketId,
          outcome: 'VALID_OFFLINE',
          scannedAtUtc: new Date(Date.now() - 250_000).toISOString(),
        },
        {
          clientLogUuid: logCancel3AUuid,
          tripId: tripA1Id,
          ticketId: cancelledTicket.ticketId,
          outcome: 'VALID_OFFLINE',
          scannedAtUtc: new Date(Date.now() - 200_000).toISOString(),
        },
        {
          clientLogUuid: logLocalRejectUuid,
          tripId: tripA1Id,
          ticketId: t2B.ticketId,
          outcome: 'ALREADY_SCANNED_LOCALLY',
          scannedAtUtc: new Date(Date.now() - 150_000).toISOString(),
        },
        {
          clientLogUuid: logWrongOpUuid,
          tripId: tripA1Id,
          ticketId: tripB1Ticket.ticketId,
          outcome: 'VALID_OFFLINE',
          scannedAtUtc: new Date(Date.now() - 100_000).toISOString(),
        },
      ],
    };

    // Execute 10x duplicate replay of identical batch (`NFR-012`)
    const replayResponses: OfflineSyncBatchResponseDto[] = [];
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const res = await request(server)
        .post('/api/v1/offline/sync-logs')
        .set('Authorization', `Bearer ${staffA1Token}`)
        .send(batchPayload)
        .expect(200);
      replayResponses.push(res.body as OfflineSyncBatchResponseDto);
    }

    const firstBatch = replayResponses[0]!;
    expect(firstBatch.processedCount).toBe(5);
    expect(firstBatch.conflictCount).toBe(2);
    expect(firstBatch.results.map((r) => r.syncStatus)).toEqual([
      'SYNCED',
      'DUPLICATE_CONFLICT',
      'CANCELLED_CONFLICT',
      'SYNCED',
      'REJECTED',
    ]);

    for (let i = 1; i < 10; i += 1) {
      expect(replayResponses[i]).toEqual(firstBatch);
    }

    // Verify 10x replay inserted zero duplicate OVR / TVL / SCR rows
    const [ovrCount, tvlCount, scrCount, ticket2AAfter, ticket1AAfter, cancelledAfter] =
      await Promise.all([
        dbService.db
          .selectFrom('offline_verification_records')
          .select('log_uuid')
          .where('log_uuid', 'in', [
            logClean2AUuid,
            logDup1AUuid,
            logCancel3AUuid,
            logLocalRejectUuid,
            logWrongOpUuid,
          ])
          .execute(),
        dbService.db
          .selectFrom('ticket_verification_logs')
          .select('offline_log_uuid')
          .where('offline_log_uuid', 'in', [
            logClean2AUuid,
            logDup1AUuid,
            logCancel3AUuid,
            logLocalRejectUuid,
            logWrongOpUuid,
          ])
          .execute(),
        dbService.db
          .selectFrom('sync_conflict_records')
          .select(['id', 'conflict_type'])
          .where('offline_log_uuid', 'in', [logDup1AUuid, logCancel3AUuid])
          .execute(),
        dbService.db
          .selectFrom('electronic_tickets')
          .select(['status', 'used_at_utc'])
          .where('id', '=', t2A.id)
          .executeTakeFirstOrThrow(),
        dbService.db
          .selectFrom('electronic_tickets')
          .select(['status', 'used_at_utc'])
          .where('id', '=', t1A.id)
          .executeTakeFirstOrThrow(),
        dbService.db
          .selectFrom('electronic_tickets')
          .select('status')
          .where('id', '=', cancelledTicket.id)
          .executeTakeFirstOrThrow(),
      ]);

    expect(ovrCount).toHaveLength(5);
    expect(tvlCount).toHaveLength(5);
    expect(scrCount).toHaveLength(2);
    expect(ticket2AAfter.status).toBe('USED');
    // Authoritative central states MUST NOT be overwritten (`NFR-031`, `BR-065`)
    expect(ticket1AAfter.status).toBe('USED');
    expect(ticket1AAfter.used_at_utc?.toISOString()).toBe(
      original1ABefore.used_at_utc?.toISOString(),
    );
    expect(cancelledAfter.status).toBe('CANCELLED');

    const dupConflictId = firstBatch.results[1]!.conflictId!;
    const cancelConflictId = firstBatch.results[2]!.conflictId!;

    // 3. Tenant isolation & role checks on conflict management (`SD-15`, `BR-005`)
    await request(server)
      .get('/api/v1/operator/sync-conflicts')
      .set('Authorization', `Bearer ${staffA1Token}`)
      .expect(403);

    const opBConflicts = (
      await request(server)
        .get('/api/v1/operator/sync-conflicts')
        .set('Authorization', `Bearer ${mgrBToken}`)
        .expect(200)
    ).body as { data: SyncConflictRecordDto[]; pagination: PaginationMeta };
    expect(
      opBConflicts.data.some(
        (c) => c.id === dupConflictId || c.id === cancelConflictId,
      ),
    ).toBe(false);

    // Cross-tenant resolution attempt blocked (404)
    await request(server)
      .patch(`/api/v1/operator/sync-conflicts/${dupConflictId}/resolve`)
      .set('Authorization', `Bearer ${mgrBToken}`)
      .send({
        resolutionOutcome: 'ACCEPTED_OPERATIONAL_ERROR',
        resolutionNote: 'Should not succeed cross-tenant.',
      })
      .expect(404);

    // Suspend Operator A -> BR-008 still allows closing conflicts for prior trips!
    await request(server)
      .patch(`/api/v1/admin/operators/${opAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Post-trip audit.' })
      .expect(200);

    const openConflicts = (
      await request(server)
        .get('/api/v1/operator/sync-conflicts')
        .set('Authorization', `Bearer ${mgrAToken}`)
        .query({ status: 'OPEN' })
        .expect(200)
    ).body as { data: SyncConflictRecordDto[]; pagination: PaginationMeta };
    const dupRecord = openConflicts.data.find((c) => c.id === dupConflictId)!;
    expect(dupRecord.primaryScan).not.toBeNull();
    expect(dupRecord.conflictingScan).toBeDefined();

    // Whitespace / short resolutionNote rejected (`400`, `SD-15`)
    await request(server)
      .patch(`/api/v1/operator/sync-conflicts/${dupConflictId}/resolve`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        resolutionOutcome: 'ACCEPTED_OPERATIONAL_ERROR',
        resolutionNote: '   ok  ',
      })
      .expect(400);

    // Valid manager closure resolves BOTH conflict & OVR status -> RESOLVED + writes audit log
    const resolvedDup = (
      await request(server)
        .patch(`/api/v1/operator/sync-conflicts/${dupConflictId}/resolve`)
        .set('Authorization', `Bearer ${mgrAToken}`)
        .send({
          resolutionOutcome: 'ACCEPTED_OPERATIONAL_ERROR',
          resolutionNote:
            'Verified first online boarding at main gate; second offline scan was backup tablet.',
        })
        .expect(200)
    ).body as SyncConflictRecordDto;

    expect(resolvedDup.status).toBe('RESOLVED');
    expect(resolvedDup.resolutionOutcome).toBe('ACCEPTED_OPERATIONAL_ERROR');
    expect(resolvedDup.resolvedAtUtc).not.toBeNull();

    // Double resolution rejected (`409 CONFLICT_ALREADY_RESOLVED`)
    const dupResolveAttempt = await request(server)
      .patch(`/api/v1/operator/sync-conflicts/${dupConflictId}/resolve`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        resolutionOutcome: 'FLAGGED_UNAUTHORIZED_BOARDING',
        resolutionNote: 'Attempt overwrite.',
      })
      .expect(409);
    expect((dupResolveAttempt.body as ErrorResponseBody).error.code).toBe(
      'CONFLICT_ALREADY_RESOLVED',
    );

    const [ovrAfterResolve, auditRow] = await Promise.all([
      dbService.db
        .selectFrom('offline_verification_records')
        .select('sync_status')
        .where('log_uuid', '=', logDup1AUuid)
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('audit_logs')
        .select('action_type')
        .where('target_entity_id', '=', dupConflictId)
        .where('action_type', '=', 'SYNC_CONFLICT_RESOLVED')
        .executeTakeFirstOrThrow(),
    ]);
    expect(ovrAfterResolve.sync_status).toBe('RESOLVED');
    expect(auditRow.action_type).toBe('SYNC_CONFLICT_RESOLVED');
  });
});
