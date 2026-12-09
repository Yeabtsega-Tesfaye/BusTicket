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
import type {
  BusDto,
  SeatLayoutResponseDto,
} from '../src/modules/buses/dto/buses.dto';
import type { LocationDto } from '../src/modules/locations/dto/locations.dto';
import type { OperatorProfileDto } from '../src/modules/operators/dto/operators.dto';
import type { DirectRouteDto } from '../src/modules/routes/dto/routes.dto';
import type { StaffAccountDto } from '../src/modules/staff/dto/staff.dto';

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

  let seatIdx = 1;
  for (let row = 2; row <= 6; row += 1) {
    cells.push({
      rowNumber: row,
      columnNumber: 1,
      cellType: 'SEAT',
      seatLabel: `${row - 1}A`,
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
      seatLabel: `${row - 1}B`,
      positionType: 'WINDOW',
    });
    seatIdx += 2;
  }
  void seatIdx;

  return { rows: 6, columns: 3, cells };
}

describe('Operator, Fleet, Locations, Staff & Routes Integration (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let passwordHashService: PasswordHashService;
  let rateLimitService: AuthRateLimitService;
  let authMailService: AuthMailService;
  let adminAccessToken: string;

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
    const adminEmail = `sysadmin-${suffix}@bte.test`;
    const adminPassHash = await passwordHashService.hash('AdminPass#2026');

    await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Platform Admin',
        email: adminEmail,
        phone_number: randomMobile(),
        password_hash: adminPassHash,
        role: 'SYSTEM_ADMIN',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .execute();

    const server = app.getHttpServer() as App;
    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'AdminPass#2026' })
      .expect(200);
    adminAccessToken = (loginRes.body as AuthTokenResponseDto).accessToken;
  });

  beforeEach(() => {
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  it('manages standardized bilingual locations and soft-deactivation (FR-023..FR-025, FR-107)', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 6);
    const cityEn = `Bahir Dar ${suffix}`;
    const cityAm = `ባህር ዳር ${suffix}`;

    const createdRes = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        nameEn: cityEn,
        nameAm: cityAm,
        region: 'Amhara',
        terminalNameEn: `Main Terminal ${suffix}`,
        terminalNameAm: `ዋና መናኸሪያ ${suffix}`,
      })
      .expect(201);

    const created = createdRes.body as LocationDto;
    expect(created.nameAm).toBe(cityAm);
    expect(created.status).toBe('ACTIVE');

    // Duplicate city + terminal rejected
    const dupRes = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        nameEn: cityEn.toLowerCase(),
        nameAm: cityAm,
        region: 'Amhara',
        terminalNameEn: `main terminal ${suffix}`,
        terminalNameAm: `ዋና መናኸሪያ ${suffix}`,
      })
      .expect(409);
    expect((dupRes.body as ErrorResponseBody).error.code).toBe(
      'LOCATION_EXISTS',
    );

    // Public Amharic search returns active location
    const searchRes = await request(server)
      .get('/api/v1/locations')
      .query({ search: cityAm })
      .expect(200);
    const searchBody = searchRes.body as { data: LocationDto[] };
    expect(searchBody.data.some((loc) => loc.id === created.id)).toBe(true);

    // Soft-deactivate removes from public list while keeping record intact
    const patchRes = await request(server)
      .patch(`/api/v1/admin/locations/${created.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'INACTIVE' })
      .expect(200);
    expect((patchRes.body as LocationDto).status).toBe('INACTIVE');

    const afterDeactivate = await request(server)
      .get('/api/v1/locations')
      .query({ search: cityAm })
      .expect(200);
    expect(
      (afterDeactivate.body as { data: LocationDto[] }).data.some(
        (loc) => loc.id === created.id,
      ),
    ).toBe(false);
  });

  it('enforces operator onboarding approval gating (BR-004), suspension policy (BR-008), tenant isolation (BR-005), staff revocation (FR-018), bus seat-layout locks (BR-012), and route uniqueness (BR-014..BR-016)', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 8);

    // 1. Create active bilingual Origin & Destination + one inactive location
    const originRes = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        nameEn: `Addis Ababa ${suffix}`,
        nameAm: `አዲስ አበባ ${suffix}`,
        region: 'Addis Ababa',
        terminalNameEn: `Lamberet ${suffix}`,
        terminalNameAm: `ላምበረት ${suffix}`,
      })
      .expect(201);
    const origin = originRes.body as LocationDto;

    const destRes = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        nameEn: `Hawassa ${suffix}`,
        nameAm: `ሀዋሳ ${suffix}`,
        region: 'Sidama',
        terminalNameEn: `Hawassa Main ${suffix}`,
        terminalNameAm: `ሀዋሳ ዋና ${suffix}`,
      })
      .expect(201);
    const dest = destRes.body as LocationDto;

    const inactiveLocRes = await request(server)
      .post('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        nameEn: `Old Stop ${suffix}`,
        nameAm: `የቆየ ${suffix}`,
        region: 'Oromia',
        terminalNameEn: `Old Terminal ${suffix}`,
        terminalNameAm: `የቆየ መናኸሪያ ${suffix}`,
      })
      .expect(201);
    const inactiveLoc = inactiveLocRes.body as LocationDto;

    await request(server)
      .patch(`/api/v1/admin/locations/${inactiveLoc.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'INACTIVE' })
      .expect(200);

    const adminInactiveLocs = await request(server)
      .get('/api/v1/admin/locations')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .query({ status: 'INACTIVE' })
      .expect(200);
    expect(
      (adminInactiveLocs.body as { data: LocationDto[] }).data.some(
        (loc) => loc.id === inactiveLoc.id && loc.status === 'INACTIVE',
      ),
    ).toBe(true);

    // 2. Register Operator R (for rejection test), Operator A, and Operator B
    const regRejectRes = await request(server)
      .post('/api/v1/operators/register')
      .send({
        legalName: `Reject Line ${suffix}`,
        licenseNumber: `LIC-R-${suffix}`,
        contactEmail: `regr-${suffix}@bte.test`,
        contactPhone: '0115511001',
        managerFullName: 'Reject Manager',
        managerEmail: `mgrr-${suffix}@bte.test`,
        managerPassword: 'ManagerPass#1',
      })
      .expect(201);
    const opReject = regRejectRes.body as OperatorProfileDto;
    expect(opReject.status).toBe('PENDING_APPROVAL');

    // Rejection without reason -> 400 REJECTION_REASON_REQUIRED
    const missingReasonRes = await request(server)
      .post(`/api/v1/admin/operators/${opReject.id}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ decision: 'REJECT' })
      .expect(400);
    expect((missingReasonRes.body as ErrorResponseBody).error.code).toBe(
      'REJECTION_REASON_REQUIRED',
    );

    const rejectedRes = await request(server)
      .post(`/api/v1/admin/operators/${opReject.id}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        decision: 'REJECT',
        rejectionReason: 'Expired transport license document.',
      })
      .expect(200);
    expect((rejectedRes.body as OperatorProfileDto).status).toBe('REJECTED');

    // Double review -> 409 ALREADY_REVIEWED
    await request(server)
      .post(`/api/v1/admin/operators/${opReject.id}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ decision: 'APPROVE' })
      .expect(409);

    const mgrAEmail = `mgra-${suffix}@bte.test`;
    const regARes = await request(server)
      .post('/api/v1/operators/register')
      .send({
        legalName: `Selam Line ${suffix}`,
        licenseNumber: `LIC-A-${suffix}`,
        contactEmail: `infoa-${suffix}@bte.test`,
        contactPhone: '0115512233',
        headquartersAddress: 'Meskel Square, Addis Ababa',
        managerFullName: 'Selam Manager',
        managerEmail: mgrAEmail,
        managerPassword: 'ManagerPass#1',
      })
      .expect(201);
    const opA = regARes.body as OperatorProfileDto;

    // Pending operator manager cannot log in before Admin approval (BR-004)
    const preApproveLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: mgrAEmail, password: 'ManagerPass#1' })
      .expect(403);
    expect((preApproveLogin.body as ErrorResponseBody).error.code).toBe(
      'OPERATOR_NOT_APPROVED',
    );

    // Non-admin cannot approve operator
    // First register Operator B
    const mgrBEmail = `mgrb-${suffix}@bte.test`;
    const regBRes = await request(server)
      .post('/api/v1/operators/register')
      .send({
        legalName: `Abay Line ${suffix}`,
        licenseNumber: `LIC-B-${suffix}`,
        contactEmail: `infob-${suffix}@bte.test`,
        contactPhone: '0115514455',
        managerFullName: 'Abay Manager',
        managerEmail: mgrBEmail,
        managerPassword: 'ManagerPass#2',
      })
      .expect(201);
    const opB = regBRes.body as OperatorProfileDto;

    // Admin lists pending & approves A and B
    const adminListRes = await request(server)
      .get('/api/v1/admin/operators')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .query({ status: 'PENDING_APPROVAL', limit: 100 })
      .expect(200);
    const adminList = adminListRes.body as {
      data: OperatorProfileDto[];
      pagination: PaginationMeta;
    };
    expect(adminList.data.some((op) => op.id === opA.id)).toBe(true);

    await request(server)
      .post(`/api/v1/admin/operators/${opA.id}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    await request(server)
      .post(`/api/v1/admin/operators/${opB.id}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    const loginARes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: mgrAEmail, password: 'ManagerPass#1' })
      .expect(200);
    const mgrAToken = (loginARes.body as AuthTokenResponseDto).accessToken;

    const loginBRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: mgrBEmail, password: 'ManagerPass#2' })
      .expect(200);
    const mgrBToken = (loginBRes.body as AuthTokenResponseDto).accessToken;

    // Manager A cannot review operators (403)
    await request(server)
      .post(`/api/v1/admin/operators/${opB.id}/review`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ decision: 'APPROVE' })
      .expect(403);

    // Operator A views & updates own profile
    const profileRes = await request(server)
      .get('/api/v1/operator/profile')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .expect(200);
    expect((profileRes.body as OperatorProfileDto).contactPhone).toBe(
      '+251115512233',
    );

    const updatedProfileRes = await request(server)
      .patch('/api/v1/operator/profile')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ headquartersAddress: 'Bole Medhanialem' })
      .expect(200);
    expect(
      (updatedProfileRes.body as OperatorProfileDto).headquartersAddress,
    ).toBe('Bole Medhanialem');

    // Cross-tenant spoofing on /operator/profile -> 403 CROSS_TENANT_ACCESS
    const spoofProfileRes = await request(server)
      .get(`/api/v1/operator/profile?operatorId=${opB.id}`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .expect(403);
    expect((spoofProfileRes.body as ErrorResponseBody).error.code).toBe(
      'CROSS_TENANT_ACCESS',
    );

    // 3. Staff lifecycle + deactivation immediate token revocation (FR-015..FR-018)
    const staffEmail = `staffa-${suffix}@bte.test`;
    const staffPhone = `09${String(randomInt(10_000_000, 99_999_999))}`;
    const staffCreateRes = await request(server)
      .post('/api/v1/operator/staff')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        fullName: 'Kebede Verifier',
        email: staffEmail,
        phone: staffPhone,
        password: 'StaffPass#123',
      })
      .expect(201);
    const staff = staffCreateRes.body as StaffAccountDto;
    expect(staff.operatorId).toBe(opA.id);
    expect(staff.status).toBe('ACTIVE');

    const staffLoginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: staffEmail, password: 'StaffPass#123' })
      .expect(200);
    const staffTokens = staffLoginRes.body as AuthTokenResponseDto;

    // Operator B cannot view or mutate Operator A's staff
    const staffListBRes = await request(server)
      .get('/api/v1/operator/staff')
      .set('Authorization', `Bearer ${mgrBToken}`)
      .expect(200);
    expect(
      (staffListBRes.body as { data: StaffAccountDto[] }).data.some(
        (item) => item.id === staff.id,
      ),
    ).toBe(false);

    await request(server)
      .patch(`/api/v1/operator/staff/${staff.id}`)
      .set('Authorization', `Bearer ${mgrBToken}`)
      .send({ status: 'INACTIVE' })
      .expect(404);

    // Operator A deactivates staff -> refresh token revoked in DB (401) & active JWT rejected immediately (403) (FR-018)
    await request(server)
      .patch(`/api/v1/operator/staff/${staff.id}`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ status: 'INACTIVE' })
      .expect(200);

    const revokedRefreshRes = await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: staffTokens.refreshToken })
      .expect(401);
    expect((revokedRefreshRes.body as ErrorResponseBody).error.code).toBe(
      'INVALID_OR_REVOKED_REFRESH_TOKEN',
    );

    await request(server)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ refreshToken: staffTokens.refreshToken })
      .expect(403);

    // 4. Bus registration, global unique plate, seat layout, and immutability checks
    const plate = `ET-3-${suffix.toUpperCase()}`;
    const busARes = await request(server)
      .post('/api/v1/operator/buses')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        plateNumber: plate.toLowerCase(),
        model: 'Yutong ZK6122H9',
        busClass: 'VIP',
        seatCapacity: 10,
      })
      .expect(201);
    const busA = busARes.body as BusDto;
    expect(busA.plateNumber).toBe(plate);
    expect(busA.seatLayoutConfigured).toBe(false);

    // Operator B registering identical plate -> 409 DUPLICATE_PLATE_NUMBER (BR-010)
    const dupPlateRes = await request(server)
      .post('/api/v1/operator/buses')
      .set('Authorization', `Bearer ${mgrBToken}`)
      .send({
        plateNumber: plate,
        model: 'King Long',
        busClass: 'STANDARD',
        seatCapacity: 10,
      })
      .expect(409);
    expect((dupPlateRes.body as ErrorResponseBody).error.code).toBe(
      'DUPLICATE_PLATE_NUMBER',
    );

    // Capacity mismatch rejected (BR-011)
    const badLayout = buildTenSeatLayout();
    badLayout.cells.pop();
    const mismatchRes = await request(server)
      .put(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send(badLayout)
      .expect(400);
    expect((mismatchRes.body as ErrorResponseBody).error.code).toBe(
      'SEAT_CAPACITY_MISMATCH',
    );

    // Valid seat layout saved & retrieved
    const validLayout = buildTenSeatLayout();
    await request(server)
      .put(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send(validLayout)
      .expect(200);

    const getLayoutRes = await request(server)
      .get(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .expect(200);
    expect((getLayoutRes.body as SeatLayoutResponseDto).cells).toHaveLength(
      validLayout.cells.length,
    );

    // Operator B cannot view Operator A's bus layout (BR-005)
    await request(server)
      .get(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrBToken}`)
      .expect(404);

    // 5. Direct Routes creation, validation, uniqueness & cross-tenant independence
    const sameLocRes = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: origin.id,
        destinationLocationId: origin.id,
        estimatedDurationMinutes: 60,
        distanceKm: 50,
      })
      .expect(400);
    expect((sameLocRes.body as ErrorResponseBody).error.code).toBe(
      'SAME_ORIGIN_DESTINATION',
    );

    const inactiveRouteRes = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: origin.id,
        destinationLocationId: inactiveLoc.id,
        estimatedDurationMinutes: 120,
        distanceKm: 100,
      })
      .expect(400);
    expect((inactiveRouteRes.body as ErrorResponseBody).error.code).toBe(
      'INACTIVE_LOCATION',
    );

    const routeARes = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        estimatedDurationMinutes: 300,
        distanceKm: 275,
      })
      .expect(201);
    const routeA = routeARes.body as DirectRouteDto;
    expect(routeA.origin.nameEn).toBe(origin.nameEn);
    expect(routeA.distanceKm).toBe(275);

    // Duplicate active direct route for Operator A -> 409 DUPLICATE_DIRECT_ROUTE (BR-015)
    const dupRouteRes = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        estimatedDurationMinutes: 310,
        distanceKm: 275,
      })
      .expect(409);
    expect((dupRouteRes.body as ErrorResponseBody).error.code).toBe(
      'DUPLICATE_DIRECT_ROUTE',
    );

    // Operator B can register the same city pair independently (multi-operator isolation)
    await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrBToken}`)
      .send({
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        estimatedDurationMinutes: 310,
        distanceKm: 275,
      })
      .expect(201);

    // 6. Historical COMPLETED trip does NOT block seat layout rebuild (ON DELETE SET NULL)
    const completedTrip = await dbService.db
      .insertInto('trips')
      .values({
        operator_id: opA.id,
        route_id: routeA.id,
        bus_id: busA.id,
        departure_time_utc: new Date(Date.now() - 48 * 3600 * 1000),
        estimated_arrival_time_utc: new Date(Date.now() - 42 * 3600 * 1000),
        base_fare_etb: '900.00',
        status: 'COMPLETED',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const firstTemplate = await dbService.db
      .selectFrom('bus_seat_templates')
      .select(['id', 'seat_label'])
      .where('bus_id', '=', busA.id)
      .where('cell_type', '=', 'SEAT')
      .limit(1)
      .executeTakeFirstOrThrow();

    await dbService.db
      .insertInto('trip_seat_inventory')
      .values({
        trip_id: completedTrip.id,
        seat_template_id: firstTemplate.id,
        seat_label: firstTemplate.seat_label!,
        status: 'BOOKED',
      })
      .execute();

    // Reconfiguring layout succeeds cleanly when only historical COMPLETED trip exists
    await request(server)
      .put(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send(validLayout)
      .expect(200);

    // 7. Future PUBLISHED trip with active BOOKED seat blocks layout update, bus deactivation, & route deactivation (BR-012, BR-016)
    const futureTrip = await dbService.db
      .insertInto('trips')
      .values({
        operator_id: opA.id,
        route_id: routeA.id,
        bus_id: busA.id,
        departure_time_utc: new Date(Date.now() + 48 * 3600 * 1000),
        estimated_arrival_time_utc: new Date(Date.now() + 54 * 3600 * 1000),
        base_fare_etb: '1250.00',
        status: 'PUBLISHED',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const currentTemplate = await dbService.db
      .selectFrom('bus_seat_templates')
      .select(['id', 'seat_label'])
      .where('bus_id', '=', busA.id)
      .where('cell_type', '=', 'SEAT')
      .limit(1)
      .executeTakeFirstOrThrow();

    await dbService.db
      .insertInto('trip_seat_inventory')
      .values({
        trip_id: futureTrip.id,
        seat_template_id: currentTemplate.id,
        seat_label: currentTemplate.seat_label!,
        status: 'BOOKED',
      })
      .execute();

    const lockedLayoutRes = await request(server)
      .put(`/api/v1/operator/buses/${busA.id}/seat-layout`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send(validLayout)
      .expect(409);
    expect((lockedLayoutRes.body as ErrorResponseBody).error.code).toBe(
      'SEAT_LAYOUT_LOCKED',
    );

    const lockedBusRes = await request(server)
      .patch(`/api/v1/operator/buses/${busA.id}`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ status: 'INACTIVE' })
      .expect(409);
    expect((lockedBusRes.body as ErrorResponseBody).error.code).toBe(
      'BUS_HAS_ACTIVE_BOOKED_TRIPS',
    );

    const lockedRouteRes = await request(server)
      .patch(`/api/v1/operator/routes/${routeA.id}`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ status: 'INACTIVE' })
      .expect(409);
    expect((lockedRouteRes.body as ErrorResponseBody).error.code).toBe(
      'ROUTE_HAS_ACTIVE_BOOKED_TRIPS',
    );

    // 8. Admin suspends Operator A -> read profile allowed (BR-008), fleet/route mutations blocked (403 OPERATOR_SUSPENDED)
    await request(server)
      .patch(`/api/v1/admin/operators/${opA.id}/status`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'SUSPENDED', reason: 'Safety inspection pending.' })
      .expect(200);

    await request(server)
      .get('/api/v1/operator/profile')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .expect(200);

    const suspendedBusRes = await request(server)
      .post('/api/v1/operator/buses')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        plateNumber: `ET-3-SUSP-${suffix.toUpperCase()}`,
        model: 'Yutong',
        busClass: 'STANDARD',
        seatCapacity: 20,
      })
      .expect(403);
    expect((suspendedBusRes.body as ErrorResponseBody).error.code).toBe(
      'OPERATOR_SUSPENDED',
    );

    // Reactivate Operator A -> unbooked route can be created/deactivated cleanly
    await request(server)
      .patch(`/api/v1/admin/operators/${opA.id}/status`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'APPROVED', reason: 'Inspection cleared.' })
      .expect(200);

    const reverseRouteRes = await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: dest.id,
        destinationLocationId: origin.id,
        estimatedDurationMinutes: 300,
        distanceKm: 275,
      })
      .expect(201);
    const reverseRoute = reverseRouteRes.body as DirectRouteDto;

    await request(server)
      .patch(`/api/v1/operator/routes/${reverseRoute.id}`)
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({ status: 'INACTIVE' })
      .expect(200);

    // Re-creating previously deactivated city pair now succeeds (partial unique index only applies to is_active = TRUE)
    await request(server)
      .post('/api/v1/operator/routes')
      .set('Authorization', `Bearer ${mgrAToken}`)
      .send({
        originLocationId: dest.id,
        destinationLocationId: origin.id,
        estimatedDurationMinutes: 295,
        distanceKm: 275,
      })
      .expect(201);
  });
});
