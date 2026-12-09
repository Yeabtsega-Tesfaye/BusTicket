import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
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
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import type { PassengerProfileDto } from '../src/modules/passengers/dto/passengers.dto';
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

describe('Seat Holds, 100-Request Concurrency Gate, Bookings & Passenger Profiles (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let passwordHashService: PasswordHashService;
  let rateLimitService: AuthRateLimitService;
  let holdExpirationService: HoldExpirationService;
  let adminToken: string;
  let managerToken: string;
  let operatorId: string;
  let routeId: string;
  let busId: string;
  let tripId: string;
  let passengerAToken: string;
  let passengerAId: string;
  let passengerAPhone: string;
  let passengerBToken: string;
  let passengerBId: string;
  let passengerBPhone: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);

    dbService = moduleRef.get(DatabaseService);
    passwordHashService = moduleRef.get(PasswordHashService);
    rateLimitService = moduleRef.get(AuthRateLimitService);
    holdExpirationService = moduleRef.get(HoldExpirationService);
    const authMailService = moduleRef.get(AuthMailService);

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
    const adminEmail = `s4-admin-${tag}@bte.test`;

    await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Slice 4 Admin',
        email: adminEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'SYSTEM_ADMIN',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .execute();

    passengerAPhone = randomMobile();
    const pAEmail = `s4-pax-a-${tag}@bte.test`;
    const paxA = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Passenger Alpha',
        email: pAEmail,
        phone_number: passengerAPhone,
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    passengerAId = paxA.id;

    // Seed Passenger B without a `passenger_profiles` row to verify GET/PATCH upsert resilience.
    passengerBPhone = randomMobile();
    const pBEmail = `s4-pax-b-${tag}@bte.test`;
    const paxB = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Passenger Beta',
        email: pBEmail,
        phone_number: passengerBPhone,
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
          nameEn: `Addis S4 ${tag}`,
          nameAm: `አዲስ S4 ${tag}`,
          region: 'Addis Ababa',
          terminalNameEn: `Lamberet S4 ${tag}`,
          terminalNameAm: `ላምበረት S4 ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const dest = (
      await request(server)
        .post('/api/v1/admin/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nameEn: `Gondar S4 ${tag}`,
          nameAm: `ጎንደር S4 ${tag}`,
          region: 'Amhara',
          terminalNameEn: `Gondar Main ${tag}`,
          terminalNameAm: `ጎንደር ዋና ${tag}`,
        })
        .expect(201)
    ).body as LocationDto;

    const mgrEmail = `s4-mgr-${tag}@bte.test`;
    const op = (
      await request(server)
        .post('/api/v1/operators/register')
        .send({
          legalName: `Ethio S4 Line ${tag}`,
          licenseNumber: `LIC-S4-${tag}`,
          contactEmail: `op-s4-${tag}@bte.test`,
          contactPhone: '0115517788',
          managerFullName: 'Manager S4',
          managerEmail: mgrEmail,
          managerPassword: 'ManagerPass#1',
        })
        .expect(201)
    ).body as OperatorProfileDto;
    operatorId = op.id;

    await request(server)
      .post(`/api/v1/admin/operators/${operatorId}/review`)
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
          plateNumber: `ET-S4-${tag.toUpperCase()}`,
          model: 'Yutong ZK6122H9',
          busClass: 'VIP',
          seatCapacity: 12,
        })
        .expect(201)
    ).body as BusDto;
    busId = bus.id;

    await request(server)
      .put(`/api/v1/operator/buses/${busId}/seat-layout`)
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
          estimatedDurationMinutes: 480,
          distanceKm: 650,
        })
        .expect(201)
    ).body as DirectRouteDto;
    routeId = route.id;

    const depUtc = new Date(Date.now() + 72 * 3600_000);
    const arrUtc = new Date(depUtc.getTime() + 8 * 3600_000);
    const trip = (
      await request(server)
        .post('/api/v1/operator/trips')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          routeId,
          busId,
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
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  it('passes NFR-027 100-concurrent-request seat hold contention (1 winner, 99 409 Conflict, zero partial holds) and allows parallel disjoint holds', async () => {
    const server = app.getHttpServer() as App;

    // 100 simultaneous competing requests all contending on seat '2A'
    // (alternating ['2A', '2B'], ['2B', '2A'], and ['2A', '1B'] to verify deadlock-free ORDER BY lock & BR-032 all-or-nothing rollback).
    const payloads = Array.from({ length: 100 }, (_, idx) => {
      if (idx % 3 === 0) {
        return ['2A', '2B'];
      }
      if (idx % 3 === 1) {
        return ['2B', '2A'];
      }
      return ['2A', '1B'];
    });

    const responses = await Promise.all(
      payloads.map((seatLabels, idx) =>
        request(server)
          .post(`/api/v1/trips/${tripId}/holds`)
          .set(
            'Authorization',
            `Bearer ${idx % 2 === 0 ? passengerAToken : passengerBToken}`,
          )
          .send({ seatLabels }),
      ),
    );

    const created = responses.filter((res) => res.status === 201);
    const rejected = responses.filter((res) => res.status === 409);

    expect(created).toHaveLength(1);
    expect(rejected).toHaveLength(99);
    for (const conflict of rejected) {
      expect((conflict.body as ErrorResponseBody).error.code).toBe(
        'SEATS_UNAVAILABLE',
      );
    }

    const winnerHold = created[0]!.body as SeatHoldResponseDto;
    expect(winnerHold.status).toBe('ACTIVE');
    expect(winnerHold.seatLabels).toContain('2A');

    // Verify all requested seats in the winner hold are HELD and non-winner seats suffered zero partial holds (BR-032).
    const inventoryRows = await dbService.db
      .selectFrom('trip_seat_inventory')
      .select(['seat_label', 'status', 'seat_hold_id'])
      .where('trip_id', '=', tripId)
      .where('seat_label', 'in', ['1B', '2A', '2B', '4A', '4B'])
      .execute();

    for (const label of ['1B', '2A', '2B']) {
      const row = inventoryRows.find((r) => r.seat_label === label);
      if (row) {
        if (winnerHold.seatLabels.includes(label)) {
          expect(row.status).toBe('HELD');
          expect(row.seat_hold_id).toBe(winnerHold.holdId);
        } else {
          expect(row.status).toBe('AVAILABLE');
          expect(row.seat_hold_id).toBeNull();
        }
      }
    }

    // Independent disjoint seat holds run in parallel without blocking (`trips FOR SHARE`).
    const [res4A, res4B] = await Promise.all([
      request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ seatLabels: ['4A'] }),
      request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${passengerBToken}`)
        .send({ seatLabels: ['4B'] }),
    ]);

    expect(res4A.status).toBe(201);
    expect(res4B.status).toBe(201);
  });

  it('supports Idempotency-Key replay/conflict, manual hold release with booking expiration cleanup, and <= 60s expired-hold sweeper', async () => {
    const server = app.getHttpServer() as App;

    // Invalid UUID header rejected before DB write
    await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', 'not-a-valid-uuid')
      .send({ seatLabels: ['5A'] })
      .expect(400);

    // Invalid seat label rejected cleanly
    const badSeatRes = await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .send({ seatLabels: ['99Z'] })
      .expect(400);
    expect((badSeatRes.body as ErrorResponseBody).error.code).toBe(
      'INVALID_SEAT_SELECTION',
    );

    const holdIdemKey = randomUUID();
    const holdCall1 = await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', holdIdemKey)
      .send({ seatLabels: ['5A', '5B'] })
      .expect(201);
    const holdCall2 = await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', holdIdemKey)
      .send({ seatLabels: ['5A', '5B'] })
      .expect(201);

    const hold1 = holdCall1.body as SeatHoldResponseDto;
    const hold2 = holdCall2.body as SeatHoldResponseDto;
    expect(hold1.holdId).toBe(hold2.holdId);
    expect(hold1.seatLabels).toEqual(['5A', '5B']);
    expect(hold1.remainingSeconds).toBeGreaterThan(0);

    // Reusing same Idempotency-Key with altered payload -> 409 IDEMPOTENCY_KEY_CONFLICT
    const mismatchHoldRes = await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', holdIdemKey)
      .send({ seatLabels: ['5A'] })
      .expect(409);
    expect((mismatchHoldRes.body as ErrorResponseBody).error.code).toBe(
      'IDEMPOTENCY_KEY_CONFLICT',
    );

    // Ownership checks on GET /holds/:holdId
    await request(server)
      .get(`/api/v1/holds/${hold1.holdId}`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    const getHoldRes = await request(server)
      .get(`/api/v1/holds/${hold1.holdId}`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .expect(200);
    expect((getHoldRes.body as SeatHoldResponseDto).status).toBe('ACTIVE');

    // Create PENDING_PAYMENT multi-passenger booking with Amharic name & Idempotency-Key
    const bookingIdemKey = randomUUID();
    const createBookingPayload = {
      holdId: hold1.holdId,
      travelers: [
        {
          seatLabel: '5A',
          fullName: 'አበበ ከበደ',
          phone: '0911223344',
          idReference: 'ET-PASS-01',
        },
        {
          seatLabel: '5B',
          fullName: 'Tigist Bekele',
          phone: '+251922334455',
        },
      ],
    };

    const bk1Res = await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', bookingIdemKey)
      .send(createBookingPayload)
      .expect(201);
    const bk2Res = await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .set('Idempotency-Key', bookingIdemKey)
      .send(createBookingPayload)
      .expect(201);

    const booking = bk1Res.body as BookingDetailDto;
    expect((bk2Res.body as BookingDetailDto).id).toBe(booking.id);
    expect(booking.bookingStatus).toBe('PENDING_PAYMENT');
    expect(booking.latestPaymentStatus).toBeNull();
    expect(booking.seatCount).toBe(2);
    expect(booking.unitFareEtb).toBe(950);
    expect(booking.totalAmountEtb).toBe(1900);
    expect(booking.currency).toBe('ETB');
    expect(booking.holdExpiresAtUtc).not.toBeNull();
    expect(booking.travelers).toHaveLength(2);
    expect(booking.travelers[0]?.idReference).toBe('ET-PASS-01');
    expect(booking.travelers[1]?.idReference).toBeNull();

    // Manually release hold (SM-01 checkout abandon) -> seats return AVAILABLE and pending booking expires
    await request(server)
      .delete(`/api/v1/holds/${hold1.holdId}`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .expect(204);

    // Repeating DELETE returns 409 HOLD_NOT_ACTIVE
    const repeatDelete = await request(server)
      .delete(`/api/v1/holds/${hold1.holdId}`)
      .set('Authorization', `Bearer ${passengerAToken}`)
      .expect(409);
    expect((repeatDelete.body as ErrorResponseBody).error.code).toBe(
      'HOLD_NOT_ACTIVE',
    );

    // Migrated `seat_labels` retains held labels after release!
    const releasedHoldView = (
      await request(server)
        .get(`/api/v1/holds/${hold1.holdId}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as SeatHoldResponseDto;
    expect(releasedHoldView.status).toBe('RELEASED');
    expect(releasedHoldView.seatLabels).toEqual(['5A', '5B']);
    expect(releasedHoldView.remainingSeconds).toBe(0);

    const abandonedBookingView = (
      await request(server)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as BookingDetailDto;
    expect(abandonedBookingView.bookingStatus).toBe('EXPIRED');
    expect(abandonedBookingView.holdExpiresAtUtc).toBeNull();

    // Passenger B can immediately hold & book '5A' (proving `is_active_allocation = false` cleared cleanly)
    const paxBHolds5A = (
      await request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${passengerBToken}`)
        .send({ seatLabels: ['5A'] })
        .expect(201)
    ).body as SeatHoldResponseDto;

    await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerBToken}`)
      .send({
        holdId: paxBHolds5A.holdId,
        travelers: [
          {
            seatLabel: '5A',
            fullName: 'Passenger Beta',
            phone: passengerBPhone,
          },
        ],
      })
      .expect(201);

    // Expired-hold scheduler cleanup (`HoldExpirationService.sweepExpiredHolds`)
    const hold6A = (
      await request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ seatLabels: ['6A'] })
        .expect(201)
    ).body as SeatHoldResponseDto;

    const booking6A = (
      await request(server)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({
          holdId: hold6A.holdId,
          travelers: [
            {
              seatLabel: '6A',
              fullName: 'Abebe Late',
              phone: '0911998877',
            },
          ],
        })
        .expect(201)
    ).body as BookingDetailDto;

    // Simulate 10m TTL expiry in PostgreSQL
    const pastTime = new Date(Date.now() - 2 * 60_000);
    await dbService.db
      .updateTable('seat_holds')
      .set({
        created_at_utc: new Date(pastTime.getTime() - 600_000),
        expires_at_utc: pastTime,
      })
      .where('id', '=', hold6A.holdId)
      .execute();
    await dbService.db
      .updateTable('trip_seat_inventory')
      .set({ hold_expires_at_utc: pastTime })
      .where('seat_hold_id', '=', hold6A.holdId)
      .execute();

    // Sweeper expires the hold, frees seat 6A, transitions pending booking -> EXPIRED
    const sweptCount = await holdExpirationService.sweepExpiredHolds();
    expect(sweptCount).toBeGreaterThanOrEqual(1);

    const expiredHoldView = (
      await request(server)
        .get(`/api/v1/holds/${hold6A.holdId}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as SeatHoldResponseDto;
    expect(expiredHoldView.status).toBe('EXPIRED');
    expect(expiredHoldView.seatLabels).toEqual(['6A']);

    const expiredBookingView = (
      await request(server)
        .get(`/api/v1/bookings/${booking6A.id}`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .expect(200)
    ).body as BookingDetailDto;
    expect(expiredBookingView.bookingStatus).toBe('EXPIRED');

    // Re-holding 6A succeeds cleanly once swept
    await request(server)
      .post(`/api/v1/trips/${tripId}/holds`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .send({ seatLabels: ['6A'] })
      .expect(201);
  });

  it('enforces SD-06 booking validations, tenant isolation, and passenger profile/history (FR-007, FR-008, FR-088, BR-074)', async () => {
    const server = app.getHttpServer() as App;

    const hold = (
      await request(server)
        .post(`/api/v1/trips/${tripId}/holds`)
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({ seatLabels: ['3A', '3B'] })
        .expect(201)
    ).body as SeatHoldResponseDto;

    // Foreign hold booking rejected (403)
    await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerBToken}`)
      .send({
        holdId: hold.holdId,
        travelers: [
          { seatLabel: '3A', fullName: 'Intruder One', phone: '0911000001' },
          { seatLabel: '3B', fullName: 'Intruder Two', phone: '0911000002' },
        ],
      })
      .expect(403);

    // Seat list mismatch rejected (400 TRAVELER_SEAT_MISMATCH)
    const mismatchRes = await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .send({
        holdId: hold.holdId,
        travelers: [
          { seatLabel: '3A', fullName: 'Abebe One', phone: '0911000001' },
          { seatLabel: '1A', fullName: 'Abebe Wrong', phone: '0911000002' },
        ],
      })
      .expect(400);
    expect((mismatchRes.body as ErrorResponseBody).error.code).toBe(
      'TRAVELER_SEAT_MISMATCH',
    );

    // Valid booking creation succeeds
    const validBooking = (
      await request(server)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${passengerAToken}`)
        .send({
          holdId: hold.holdId,
          travelers: [
            { seatLabel: '3A', fullName: 'Dawit One', phone: '0911000001' },
            { seatLabel: '3B', fullName: 'Dawit Two', phone: '0911000002' },
          ],
        })
        .expect(201)
    ).body as BookingDetailDto;

    // Duplicate booking for same hold without Idempotency-Key -> 409 BOOKING_ALREADY_EXISTS_FOR_HOLD
    const dupHoldBook = await request(server)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .send({
        holdId: hold.holdId,
        travelers: [
          { seatLabel: '3A', fullName: 'Dawit One', phone: '0911000001' },
          { seatLabel: '3B', fullName: 'Dawit Two', phone: '0911000002' },
        ],
      })
      .expect(409);
    expect((dupHoldBook.body as ErrorResponseBody).error.code).toBe(
      'BOOKING_ALREADY_EXISTS_FOR_HOLD',
    );

    // Another passenger cannot inspect validBooking -> 403
    await request(server)
      .get(`/api/v1/bookings/${validBooking.id}`)
      .set('Authorization', `Bearer ${passengerBToken}`)
      .expect(403);

    // Operator Manager cannot hit PASSENGER-only profile/booking routes -> 403 FORBIDDEN_ROLE
    await request(server)
      .get('/api/v1/passengers/me')
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);

    // GET & PATCH /passengers/me (upserts missing profile for Passenger B cleanly)
    const initProfile = (
      await request(server)
        .get('/api/v1/passengers/me')
        .set('Authorization', `Bearer ${passengerBToken}`)
        .expect(200)
    ).body as PassengerProfileDto;
    expect(initProfile.id).toBe(passengerBId);
    expect(initProfile.pushEnabled).toBe(true);
    expect(initProfile.emailNotificationsEnabled).toBe(true);

    const updatedProfile = (
      await request(server)
        .patch('/api/v1/passengers/me')
        .set('Authorization', `Bearer ${passengerBToken}`)
        .send({
          fullName: 'Passenger Beta Updated',
          preferredLanguage: 'am',
          pushEnabled: false,
          emailNotificationsEnabled: true,
          fcmDeviceToken: 'fcm-device-token-abc-123',
        })
        .expect(200)
    ).body as PassengerProfileDto;

    expect(updatedProfile.fullName).toBe('Passenger Beta Updated');
    expect(updatedProfile.preferredLanguage).toBe('am');
    expect(updatedProfile.pushEnabled).toBe(false);
    expect(updatedProfile.emailNotificationsEnabled).toBe(true);

    const storedProfile = await dbService.db
      .selectFrom('passenger_profiles')
      .select(['fcm_device_token', 'notify_via_push'])
      .where('user_id', '=', passengerBId)
      .executeTakeFirstOrThrow();
    expect(storedProfile.fcm_device_token).toBe('fcm-device-token-abc-123');
    expect(storedProfile.notify_via_push).toBe(false);

    // Phone conflict + Amharic Accept-Language response localization check
    const conflictPhoneRes = await request(server)
      .patch('/api/v1/passengers/me')
      .set('Authorization', `Bearer ${passengerBToken}`)
      .set('Accept-Language', 'am')
      .send({ phone: passengerAPhone })
      .expect(409);
    const conflictBody = conflictPhoneRes.body as ErrorResponseBody;
    expect(conflictBody.error.code).toBe('ACCOUNT_EXISTS');
    expect(conflictBody.error.message).toContain('ኢሜይል ወይም ስልክ ቁጥር');

    // Booking history filtered by status for Passenger A
    const historyRes = await request(server)
      .get('/api/v1/passengers/me/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .query({ status: 'PENDING_PAYMENT', page: 1, limit: 10 })
      .expect(200);
    const historyBody = historyRes.body as {
      data: BookingDetailDto[];
      pagination: PaginationMeta;
    };
    expect(historyBody.data.some((b) => b.id === validBooking.id)).toBe(true);
    expect(
      historyBody.data.every((b) => b.bookingStatus === 'PENDING_PAYMENT'),
    ).toBe(true);

    const expiredHistoryRes = await request(server)
      .get('/api/v1/passengers/me/bookings')
      .set('Authorization', `Bearer ${passengerAToken}`)
      .query({ status: 'EXPIRED' })
      .expect(200);
    expect(
      (expiredHistoryRes.body as { data: BookingDetailDto[] }).data.every(
        (b) => b.bookingStatus === 'EXPIRED',
      ),
    ).toBe(true);
    expect(passengerAId).toBeDefined();
  });
});
