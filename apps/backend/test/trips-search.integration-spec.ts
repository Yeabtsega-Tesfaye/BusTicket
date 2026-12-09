import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { PaginationMeta } from '../src/common/dto/pagination-query.dto';
import type { ErrorResponseBody } from '../src/common/filters/http-exception.filter';
import {
  eatDateRangeToUtc,
  formatEatIso,
} from '../src/common/utils/eat-time.util';
import { DatabaseService } from '../src/database/database.service';
import type { AuthTokenResponseDto } from '../src/modules/auth/dto/auth.dto';
import { AuthMailService } from '../src/modules/auth/services/auth-mail.service';
import { AuthRateLimitService } from '../src/modules/auth/services/auth-rate-limit.service';
import { PasswordHashService } from '../src/modules/auth/services/password-hash.service';
import type { BusDto } from '../src/modules/buses/dto/buses.dto';
import type { LocationDto } from '../src/modules/locations/dto/locations.dto';
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import type { DirectRouteDto } from '../src/modules/routes/dto/routes.dto';
import type { TripStaffAssignmentDto } from '../src/modules/staff/dto/staff-assignments.dto';
import type { StaffAccountDto } from '../src/modules/staff/dto/staff.dto';
import type {
  TripManifestResponseDto,
  TripSeatAvailabilityResponseDto,
  TripSummaryDto,
} from '../src/modules/trips/dto/trips.dto';

function randomMobile(): string {
  return `+2519${String(randomInt(10_000_000, 99_999_999))}`;
}

interface LayoutCellInput {
  rowNumber: number;
  columnNumber: number;
  cellType: 'SEAT' | 'AISLE' | 'DRIVER';
  seatLabel?: string;
  positionType?: 'WINDOW' | 'AISLE' | 'MIDDLE';
}

function buildSeatLayout(
  seatPairsCount: number,
  leftLetter: string,
  rightLetter: string,
): { rows: number; columns: number; cells: LayoutCellInput[] } {
  const cells: LayoutCellInput[] = [
    { rowNumber: 1, columnNumber: 1, cellType: 'DRIVER' },
    { rowNumber: 1, columnNumber: 2, cellType: 'AISLE' },
    { rowNumber: 1, columnNumber: 3, cellType: 'AISLE' },
  ];

  for (let i = 1; i <= seatPairsCount; i += 1) {
    const row = i + 1;
    cells.push({
      rowNumber: row,
      columnNumber: 1,
      cellType: 'SEAT',
      seatLabel: `${i}${leftLetter}`,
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
      seatLabel: `${i}${rightLetter}`,
      positionType: 'WINDOW',
    });
  }

  return { rows: seatPairsCount + 1, columns: 3, cells };
}

describe('Trips, Staff Assignments, Search & Seat Maps Integration (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let passwordHashService: PasswordHashService;
  let rateLimitService: AuthRateLimitService;
  let authMailService: AuthMailService;
  let adminToken: string;
  let passengerUserId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    dbService = moduleRef.get(DatabaseService);
    passwordHashService = moduleRef.get(PasswordHashService);
    rateLimitService = moduleRef.get(AuthRateLimitService);
    authMailService = moduleRef.get(AuthMailService);

    jest
      .spyOn(authMailService, 'sendOperatorDecisionEmail')
      .mockResolvedValue(undefined);
    jest
      .spyOn(authMailService, 'sendVerificationOtp')
      .mockResolvedValue(undefined);
    jest
      .spyOn(authMailService, 'sendPasswordResetToken')
      .mockResolvedValue(undefined);

    const suffix = randomUUID().slice(0, 8);
    const adminEmail = `slice3-admin-${suffix}@bte.test`;
    const passHash = await passwordHashService.hash('AdminPass#2026');

    await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Slice 3 Admin',
        email: adminEmail,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'SYSTEM_ADMIN',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .execute();

    const passengerInserted = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Abebe Kebede',
        email: `passenger-${suffix}@bte.test`,
        phone_number: randomMobile(),
        password_hash: passHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'am',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    passengerUserId = passengerInserted.id;

    const server = app.getHttpServer() as App;
    const adminLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'AdminPass#2026' })
      .expect(200);
    adminToken = (adminLogin.body as AuthTokenResponseDto).accessToken;
  });

  beforeEach(() => {
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  async function seedApprovedOperator(tag: string): Promise<{
    operator: OperatorProfileDto;
    managerToken: string;
    staff: StaffAccountDto;
  }> {
    const server = app.getHttpServer() as App;
    const suffix = `${tag}-${randomUUID().slice(0, 6)}`;
    const mgrEmail = `mgr-${suffix}@bte.test`;

    const regRes = await request(server)
      .post('/api/v1/operators/register')
      .send({
        legalName: `Line ${suffix}`,
        licenseNumber: `LIC-${suffix}`,
        contactEmail: `op-${suffix}@bte.test`,
        contactPhone: '0115513344',
        managerFullName: `Manager ${suffix}`,
        managerEmail: mgrEmail,
        managerPassword: 'ManagerPass#1',
      })
      .expect(201);
    const operator = regRes.body as OperatorProfileDto;

    await request(server)
      .post(`/api/v1/admin/operators/${operator.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: mgrEmail, password: 'ManagerPass#1' })
      .expect(200);
    const managerToken = (loginRes.body as AuthTokenResponseDto).accessToken;

    const staffRes = await request(server)
      .post('/api/v1/operator/staff')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: `Staff ${suffix}`,
        email: `staff-${suffix}@bte.test`,
        phone: randomMobile(),
        password: 'StaffPass#1',
      })
      .expect(201);

    return {
      operator,
      managerToken,
      staff: staffRes.body as StaffAccountDto,
    };
  }

  async function createLocation(
    nameEn: string,
    nameAm: string,
    terminalEn: string,
    terminalAm: string,
  ): Promise<LocationDto> {
    const server = app.getHttpServer() as App;
    const res = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nameEn,
        nameAm,
        region: 'Ethiopia',
        terminalNameEn: terminalEn,
        terminalNameAm: terminalAm,
      })
      .expect(201);
    return res.body as LocationDto;
  }

  async function createBusWithOptionalLayout(
    token: string,
    plateNumber: string,
    busClass: 'STANDARD' | 'VIP' | 'EXECUTIVE',
    seatCapacity: number,
    layout?: { rows: number; columns: number; cells: LayoutCellInput[] },
  ): Promise<BusDto> {
    const server = app.getHttpServer() as App;
    const busRes = await request(server)
      .post('/api/v1/operator/buses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        plateNumber,
        model: 'Yutong ZK6122H9',
        busClass,
        seatCapacity,
      })
      .expect(201);
    const bus = busRes.body as BusDto;

    if (layout) {
      await request(server)
        .put(`/api/v1/operator/buses/${bus.id}/seat-layout`)
        .set('Authorization', `Bearer ${token}`)
        .send(layout)
        .expect(200);
    }

    return bus;
  }

  async function createDirectRoute(
    token: string,
    originLocationId: string,
    destinationLocationId: string,
  ): Promise<DirectRouteDto> {
    const server = app.getHttpServer() as App;
    const res = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        originLocationId,
        destinationLocationId,
        estimatedDurationMinutes: 360,
        distanceKm: 420,
      })
      .expect(201);
    return res.body as DirectRouteDto;
  }

  it('enforces bus layout & cutoff rules, GiST overlap (23P01), staff assignment tenant isolation, EAT search bounds, TalkBack seats, compatible/incompatible bus swaps, suspension policy, and cancellation refund cascade', async () => {
    const server = app.getHttpServer() as App;
    const tag = randomUUID().slice(0, 6);

    const origin = await createLocation(
      `Addis ${tag}`,
      `አዲስ ${tag}`,
      `Lamberet ${tag}`,
      `ላምበረት ${tag}`,
    );
    const dest = await createLocation(
      `Bahir Dar ${tag}`,
      `ባህር ዳር ${tag}`,
      `Bahir Terminal ${tag}`,
      `ባህር ዳር መናኸሪያ ${tag}`,
    );

    const opA = await seedApprovedOperator('A');
    const opB = await seedApprovedOperator('B');

    const busNoLayout = await createBusWithOptionalLayout(
      opA.managerToken,
      `ET-NL-${tag.toUpperCase()}`,
      'STANDARD',
      10,
    );
    const busA1 = await createBusWithOptionalLayout(
      opA.managerToken,
      `ET-A1-${tag.toUpperCase()}`,
      'VIP',
      10,
      buildSeatLayout(5, 'A', 'B'),
    );
    const busA2Superset = await createBusWithOptionalLayout(
      opA.managerToken,
      `ET-A2-${tag.toUpperCase()}`,
      'VIP',
      12,
      buildSeatLayout(6, 'A', 'B'),
    );
    const busA3Incompatible = await createBusWithOptionalLayout(
      opA.managerToken,
      `ET-A3-${tag.toUpperCase()}`,
      'STANDARD',
      10,
      buildSeatLayout(5, 'C', 'D'),
    );
    const busB1 = await createBusWithOptionalLayout(
      opB.managerToken,
      `ET-B1-${tag.toUpperCase()}`,
      'STANDARD',
      10,
      buildSeatLayout(5, 'A', 'B'),
    );

    const routeA = await createDirectRoute(
      opA.managerToken,
      origin.id,
      dest.id,
    );
    const routeB = await createDirectRoute(
      opB.managerToken,
      origin.id,
      dest.id,
    );

    // 1. Unconfigured bus layout blocked (409 SEAT_LAYOUT_NOT_FINALIZED)
    const noLayoutRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busNoLayout.id,
        departureTimeUtc: new Date(Date.now() + 5 * 3600_000).toISOString(),
        baseFareEtb: 900,
      })
      .expect(409);
    expect((noLayoutRes.body as ErrorResponseBody).error.code).toBe(
      'SEAT_LAYOUT_NOT_FINALIZED',
    );

    // 2. DRAFT allowed within 30min of departure, but publish & publishImmediately reject (<60m cutoff -> 409 TRIP_NOT_BOOKABLE)
    const closeDraftRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: new Date(Date.now() + 30 * 60_000).toISOString(),
        estimatedArrivalTimeUtc: new Date(
          Date.now() + 90 * 60_000,
        ).toISOString(),
        baseFareEtb: 850,
        publishImmediately: false,
      })
      .expect(201);
    const closeDraft = closeDraftRes.body as TripSummaryDto;
    expect(closeDraft.status).toBe('DRAFT');

    const closePublishRes = await request(server)
      .patch(`/api/v1/operator/trips/${closeDraft.id}/publish`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .expect(409);
    expect((closePublishRes.body as ErrorResponseBody).error.code).toBe(
      'TRIP_NOT_BOOKABLE',
    );

    // Cancel closeDraft so its bus slot does not interfere later
    await request(server)
      .post(`/api/v1/operator/trips/${closeDraft.id}/cancel`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ reason: 'Draft cleanup before main test trips.' })
      .expect(200);

    const immediateCutoffRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: new Date(Date.now() + 45 * 60_000).toISOString(),
        baseFareEtb: 850,
        publishImmediately: true,
      })
      .expect(409);
    expect((immediateCutoffRes.body as ErrorResponseBody).error.code).toBe(
      'TRIP_NOT_BOOKABLE',
    );

    // 3. EAT calendar date boundaries: test late-night EAT (23:30+03:00 = 20:30Z on date D) vs next morning EAT (01:30+03:00 = 22:30Z -> date D+1)
    const targetDateEat = formatEatIso(
      new Date(Date.now() + 10 * 24 * 3600_000),
    ).slice(0, 10);
    const { endUtc } = eatDateRangeToUtc(targetDateEat);

    const trip1Dep = new Date(endUtc.getTime() - 30 * 60_000); // 23:30 EAT on targetDateEat
    const trip1Arr = new Date(trip1Dep.getTime() + 6 * 3600_000);

    const trip1Res = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: trip1Dep.toISOString(),
        estimatedArrivalTimeUtc: trip1Arr.toISOString(),
        baseFareEtb: 950,
        publishImmediately: true,
      })
      .expect(201);
    const trip1 = trip1Res.body as TripSummaryDto;
    expect(trip1.status).toBe('PUBLISHED');
    expect(trip1.totalSeats).toBe(10);
    expect(trip1.availableSeats).toBe(10);
    expect(trip1.departureTimeEat).toBe(`${targetDateEat}T23:30:00+03:00`);

    // 4. GiST exclusion overlap on Bus A1 -> 409 BUS_SCHEDULE_OVERLAP
    const overlapRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: new Date(
          trip1Dep.getTime() + 2 * 3600_000,
        ).toISOString(),
        estimatedArrivalTimeUtc: new Date(
          trip1Arr.getTime() + 2 * 3600_000,
        ).toISOString(),
        baseFareEtb: 950,
      })
      .expect(409);
    expect((overlapRes.body as ErrorResponseBody).error.code).toBe(
      'BUS_SCHEDULE_OVERLAP',
    );

    // Back-to-back exact end boundary [) allowed on Bus A1
    const backToBackRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: trip1Arr.toISOString(),
        estimatedArrivalTimeUtc: new Date(
          trip1Arr.getTime() + 5 * 3600_000,
        ).toISOString(),
        baseFareEtb: 980,
      })
      .expect(201);
    expect((backToBackRes.body as TripSummaryDto).status).toBe('DRAFT');

    // Early morning EAT (01:30+03:00 on D+1) on Operator B must NOT show up when querying travelDate=D
    const nextDayDep = new Date(endUtc.getTime() + 90 * 60_000);
    await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opB.managerToken}`)
      .send({
        routeId: routeB.id,
        busId: busB1.id,
        departureTimeUtc: nextDayDep.toISOString(),
        baseFareEtb: 750,
        publishImmediately: true,
      })
      .expect(201);

    // Another cheaper PUBLISHED trip on same EAT date D (22:00+03:00) on busA3 for sort/filter testing
    const sameDayEarlierDep = new Date(endUtc.getTime() - 120 * 60_000);
    const tripCheaperRes = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA3Incompatible.id,
        departureTimeUtc: sameDayEarlierDep.toISOString(),
        estimatedArrivalTimeUtc: new Date(
          sameDayEarlierDep.getTime() + 4 * 3600_000,
        ).toISOString(),
        baseFareEtb: 650,
        publishImmediately: true,
      })
      .expect(201);
    const tripCheaper = tripCheaperRes.body as TripSummaryDto;

    // 5. Staff trip assignment + tenant isolation + soft delete/re-assignment
    const assignRes = await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ staffId: opA.staff.id })
      .expect(201);
    expect((assignRes.body as TripStaffAssignmentDto).isActive).toBe(true);

    const dupAssignRes = await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ staffId: opA.staff.id })
      .expect(409);
    expect((dupAssignRes.body as ErrorResponseBody).error.code).toBe(
      'STAFF_ALREADY_ASSIGNED',
    );

    // Cross-tenant staff assignment blocked
    await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ staffId: opB.staff.id })
      .expect(404);
    await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opB.managerToken}`)
      .send({ staffId: opB.staff.id })
      .expect(404);

    await request(server)
      .delete(
        `/api/v1/operator/trips/${trip1.id}/staff-assignments/${opA.staff.id}`,
      )
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .expect(204);

    // Re-assignment after soft removal succeeds (partial unique index)
    await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ staffId: opA.staff.id })
      .expect(201);

    const listedAssignments = await request(server)
      .get(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .expect(200);
    expect(
      (listedAssignments.body as { data: Array<{ staffId: string }> }).data.some(
        (item) => item.staffId === opA.staff.id,
      ),
    ).toBe(true);

    await request(server)
      .get(`/api/v1/operator/trips/${trip1.id}/staff-assignments`)
      .set('Authorization', `Bearer ${opB.managerToken}`)
      .expect(404);

    // 6. Seed bookings, settled payment, ticket, active hold, and expired hold on trip1
    const seatRows = await dbService.db
      .selectFrom('trip_seat_inventory')
      .selectAll()
      .where('trip_id', '=', trip1.id)
      .execute();

    const seat1A = seatRows.find((s) => s.seat_label === '1A')!;
    const seat1B = seatRows.find((s) => s.seat_label === '1B')!;
    const seat2A = seatRows.find((s) => s.seat_label === '2A')!;

    const now = new Date();
    const expiredHold = await dbService.db
      .insertInto('seat_holds')
      .values({
        passenger_id: passengerUserId,
        trip_id: trip1.id,
        seat_count: 1,
        status: 'ACTIVE',
        expires_at_utc: new Date(now.getTime() - 60_000),
        created_at_utc: new Date(now.getTime() - 600_000),
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    const activeHold = await dbService.db
      .insertInto('seat_holds')
      .values({
        passenger_id: passengerUserId,
        trip_id: trip1.id,
        seat_count: 1,
        status: 'ACTIVE',
        expires_at_utc: new Date(now.getTime() + 5 * 60_000),
        created_at_utc: now,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    const booking = await dbService.db
      .insertInto('bookings')
      .values({
        booking_reference: `BK-${tag.toUpperCase()}-1`,
        passenger_id: passengerUserId,
        trip_id: trip1.id,
        operator_id: opA.operator.id,
        seat_count: 1,
        unit_fare_etb: '950.00',
        total_amount_etb: '950.00',
        status: 'CONFIRMED',
        confirmed_at_utc: now,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    const bookingPassenger = await dbService.db
      .insertInto('booking_passengers')
      .values({
        booking_id: booking.id,
        trip_id: trip1.id,
        operator_id: opA.operator.id,
        trip_seat_id: seat1A.id,
        seat_label: '1A',
        traveler_full_name: 'Abebe Kebede',
        traveler_phone: '+251911001122',
        is_active_allocation: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    await dbService.db
      .insertInto('payment_transactions')
      .values({
        booking_id: booking.id,
        trip_id: trip1.id,
        operator_id: opA.operator.id,
        merchant_tx_ref: `CHAPA-${tag}-${randomUUID().slice(0, 6)}`,
        amount_etb: '950.00',
        currency: 'ETB',
        status: 'SUCCESSFUL',
        verified_at_utc: now,
      })
      .execute();

    await dbService.db
      .insertInto('electronic_tickets')
      .values({
        ticket_code: `TK-${tag.toUpperCase()}-1A`,
        booking_id: booking.id,
        booking_passenger_id: bookingPassenger.id,
        trip_id: trip1.id,
        operator_id: opA.operator.id,
        seat_label: '1A',
        traveler_name: 'Abebe Kebede',
        qr_payload: '{"ticket":1}',
        qr_signature: 'sig-placeholder',
        status: 'ACTIVE',
      })
      .execute();

    await dbService.db
      .updateTable('trip_seat_inventory')
      .set({ status: 'BOOKED' })
      .where('id', '=', seat1A.id)
      .execute();
    await dbService.db
      .updateTable('trip_seat_inventory')
      .set({
        status: 'HELD',
        seat_hold_id: activeHold.id,
        hold_expires_at_utc: new Date(now.getTime() + 5 * 60_000),
      })
      .where('id', '=', seat1B.id)
      .execute();
    await dbService.db
      .updateTable('trip_seat_inventory')
      .set({
        status: 'HELD',
        seat_hold_id: expiredHold.id,
        hold_expires_at_utc: new Date(now.getTime() - 60_000),
      })
      .where('id', '=', seat2A.id)
      .execute();

    // 7. Live Seat Map (GET /trips/:tripId/seats): expired hold 2A becomes AVAILABLE, active hold 1B HELD, 1A BOOKED, TalkBack labels present
    const seatsRes = await request(server)
      .get(`/api/v1/trips/${trip1.id}/seats`)
      .expect(200);
    const seatMap = seatsRes.body as TripSeatAvailabilityResponseDto;
    expect(seatMap.bus.layoutRows).toBe(6);
    expect(seatMap.bus.layoutColumns).toBe(3);

    const cell1A = seatMap.seats.find((s) => s.seatLabel === '1A')!;
    const cell1B = seatMap.seats.find((s) => s.seatLabel === '1B')!;
    const cell2A = seatMap.seats.find((s) => s.seatLabel === '2A')!;
    const driverCell = seatMap.seats.find((s) => s.cellType === 'DRIVER')!;

    expect(cell1A.state).toBe('BOOKED');
    expect(cell1A.accessibilityLabelEn).toContain('Seat 1A, Window, Booked');
    expect(cell1A.accessibilityLabelAm).toContain('መቀመጫ 1A');
    expect(cell1B.state).toBe('HELD');
    expect(cell2A.state).toBe('AVAILABLE');
    expect(driverCell.seatLabel).toBeNull();
    expect(driverCell.state).toBeNull();
    expect(driverCell.accessibilityLabelEn).toContain('Driver cabin');
    expect(driverCell.accessibilityLabelAm).toContain('የአሽከርካሪ ክፍል');

    const refreshedExpiredHold = await dbService.db
      .selectFrom('seat_holds')
      .select('status')
      .where('id', '=', expiredHold.id)
      .executeTakeFirstOrThrow();
    expect(refreshedExpiredHold.status).toBe('EXPIRED');

    // 8. Public Search (GET /trips/search): validation, EAT boundaries, sorting, passenger count filtering
    const pastSearch = await request(server)
      .get('/api/v1/trips/search')
      .query({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        travelDate: '2020-01-01',
      })
      .expect(400);
    expect((pastSearch.body as ErrorResponseBody).error.code).toBe(
      'PAST_TRAVEL_DATE',
    );

    const sameOriginSearch = await request(server)
      .get('/api/v1/trips/search')
      .query({
        originLocationId: origin.id,
        destinationLocationId: origin.id,
        travelDate: targetDateEat,
      })
      .expect(400);
    expect((sameOriginSearch.body as ErrorResponseBody).error.code).toBe(
      'SAME_ORIGIN_DESTINATION',
    );

    const searchRes = await request(server)
      .get('/api/v1/trips/search')
      .query({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        travelDate: targetDateEat,
        passengers: 2,
        sortBy: 'fare_asc',
      })
      .expect(200);
    const searchBody = searchRes.body as {
      data: TripSummaryDto[];
      pagination: PaginationMeta;
    };
    expect(searchBody.data.map((t) => t.id)).toEqual([
      tripCheaper.id,
      trip1.id,
    ]);
    expect(searchBody.data[1]?.availableSeats).toBe(8);

    // 9. Incompatible vs compatible bus swap on trip1
    const incompatibleSwap = await request(server)
      .patch(`/api/v1/operator/trips/${trip1.id}`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ busId: busA3Incompatible.id })
      .expect(409);
    expect((incompatibleSwap.body as ErrorResponseBody).error.code).toBe(
      'INCOMPATIBLE_BUS_SEAT_MAP',
    );

    const compatibleSwap = await request(server)
      .patch(`/api/v1/operator/trips/${trip1.id}`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        busId: busA2Superset.id,
        baseFareEtb: 1000,
      })
      .expect(200);
    const swappedTrip = compatibleSwap.body as TripSummaryDto;
    expect(swappedTrip.bus.id).toBe(busA2Superset.id);
    expect(swappedTrip.totalSeats).toBe(12);
    expect(swappedTrip.availableSeats).toBe(10);
    expect(swappedTrip.baseFareEtb).toBe(1000);

    const updateNotifs = await dbService.db
      .selectFrom('notification_records')
      .selectAll()
      .where('booking_id', '=', booking.id)
      .where('event_type', '=', 'TRIP_UPDATED')
      .execute();
    expect(updateNotifs).toHaveLength(1);
    expect(updateNotifs[0]?.language).toBe('am');
    expect(updateNotifs[0]?.delivery_status).toBe('QUEUED');

    // 10. Operator Suspension Policy (BR-008): creation/edits blocked (403 OPERATOR_SUSPENDED), search/seats hidden, manifest/cancel allowed
    await request(server)
      .patch(`/api/v1/admin/operators/${opA.operator.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Temporary route audit.' })
      .expect(200);

    const suspCreate = await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA1.id,
        departureTimeUtc: new Date(
          trip1Arr.getTime() + 10 * 3600_000,
        ).toISOString(),
        baseFareEtb: 900,
      })
      .expect(403);
    expect((suspCreate.body as ErrorResponseBody).error.code).toBe(
      'OPERATOR_SUSPENDED',
    );

    const suspSearch = await request(server)
      .get('/api/v1/trips/search')
      .query({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        travelDate: targetDateEat,
      })
      .expect(200);
    expect((suspSearch.body as { data: TripSummaryDto[] }).data).toHaveLength(
      0,
    );

    const suspSeats = await request(server)
      .get(`/api/v1/trips/${trip1.id}/seats`)
      .expect(410);
    expect((suspSeats.body as ErrorResponseBody).error.code).toBe(
      'TRIP_NOT_BOOKABLE',
    );

    // Manifest view & staff unassignment still succeed during suspension
    const manifestRes = await request(server)
      .get(`/api/v1/operator/trips/${trip1.id}/manifest`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .expect(200);
    const manifest = manifestRes.body as TripManifestResponseDto;
    expect(manifest.passengers).toHaveLength(1);
    expect(manifest.passengers[0]?.seatLabel).toBe('1A');
    expect(manifest.passengers[0]?.ticketStatus).toBe('ACTIVE');
    expect(manifest.summary).toEqual({
      totalSeats: 12,
      confirmedPassengers: 1,
      usedTickets: 0,
      pendingTickets: 1,
    });

    await request(server)
      .delete(
        `/api/v1/operator/trips/${trip1.id}/staff-assignments/${opA.staff.id}`,
      )
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .expect(204);

    // 11. Cancellation cascade during suspension (BR-025) + 100% refund + audit log + notification
    const cancelRes = await request(server)
      .post(`/api/v1/operator/trips/${trip1.id}/cancel`)
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({ reason: 'Mechanical inspection required before departure.' })
      .expect(200);
    expect((cancelRes.body as TripSummaryDto).status).toBe('CANCELLED');

    const [
      cancelledBooking,
      cancelledTicket,
      releasedHold,
      refundRow,
      cancelNotif,
      cancelAudit,
      reusableSeats,
    ] = await Promise.all([
      dbService.db
        .selectFrom('bookings')
        .select(['status', 'cancellation_reason'])
        .where('id', '=', booking.id)
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('electronic_tickets')
        .select('status')
        .where('booking_id', '=', booking.id)
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('seat_holds')
        .select('status')
        .where('id', '=', activeHold.id)
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('refund_transactions')
        .select(['amount_etb', 'refund_percent', 'status'])
        .where('booking_id', '=', booking.id)
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('notification_records')
        .select(['event_type', 'delivery_status', 'language'])
        .where('booking_id', '=', booking.id)
        .where('event_type', '=', 'TRIP_CANCELLED')
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('audit_logs')
        .select('action_type')
        .where('target_entity_id', '=', trip1.id)
        .where('action_type', '=', 'TRIP_CANCELLED')
        .executeTakeFirstOrThrow(),
      dbService.db
        .selectFrom('trip_seat_inventory')
        .select('status')
        .where('trip_id', '=', trip1.id)
        .execute(),
    ]);

    expect(cancelledBooking.status).toBe('CANCELLED');
    expect(cancelledTicket.status).toBe('CANCELLED');
    expect(releasedHold.status).toBe('RELEASED');
    expect(Number(refundRow.amount_etb)).toBe(950);
    expect(refundRow.refund_percent).toBe(100);
    expect(refundRow.status).toBe('PENDING');
    expect(cancelNotif.delivery_status).toBe('QUEUED');
    expect(cancelAudit.action_type).toBe('TRIP_CANCELLED');
    expect(reusableSeats.every((s) => s.status === 'AVAILABLE')).toBe(true);

    // Re-approve Operator A -> cancelled trip's time window on busA2Superset can now be reused!
    await request(server)
      .patch(`/api/v1/admin/operators/${opA.operator.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', reason: 'Cleared.' })
      .expect(200);

    await request(server)
      .post('/api/v1/operator/trips')
      .set('Authorization', `Bearer ${opA.managerToken}`)
      .send({
        routeId: routeA.id,
        busId: busA2Superset.id,
        departureTimeUtc: trip1Dep.toISOString(),
        estimatedArrivalTimeUtc: trip1Arr.toISOString(),
        baseFareEtb: 1000,
      })
      .expect(201);
  });
});
