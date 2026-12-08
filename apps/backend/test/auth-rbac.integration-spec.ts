import { randomInt, randomUUID } from 'node:crypto';
import { Body, Controller, Get, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  Roles,
  TenantOperatorId,
  TenantScoped,
} from '../src/common/decorators/auth.decorators';
import type { ErrorResponseBody } from '../src/common/filters/http-exception.filter';
import { DatabaseService } from '../src/database/database.service';
import type { AuthTokenResponseDto } from '../src/modules/auth/dto/auth.dto';
import { AuthMailService } from '../src/modules/auth/services/auth-mail.service';
import { AuthRateLimitService } from '../src/modules/auth/services/auth-rate-limit.service';
import { PasswordHashService } from '../src/modules/auth/services/password-hash.service';

@Controller('test-rbac-probe')
class TestRbacProbeController {
  @Get('admin-only')
  @Roles('SYSTEM_ADMIN')
  adminOnly(): { ok: true } {
    return { ok: true };
  }

  @Post('tenant-data')
  @Roles('OPERATOR_MANAGER', 'OPERATOR_STAFF')
  @TenantScoped()
  tenantData(
    @TenantOperatorId() operatorId: string,
    @Body() body: Record<string, unknown>,
  ): { operatorId: string; receivedKeys: number } {
    return { operatorId, receivedKeys: Object.keys(body).length };
  }
}

function randomPhoneLocal(): string {
  return `09${String(randomInt(10_000_000, 99_999_999))}`;
}

describe('Auth, RBAC, Tenant Guard & Audit Integration (PostgreSQL)', () => {
  let app: INestApplication;
  let dbService: DatabaseService;
  let passwordHashService: PasswordHashService;
  let rateLimitService: AuthRateLimitService;
  let authMailService: AuthMailService;

  const sentOtps = new Map<string, string>();
  const sentResetTokens = new Map<string, string>();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestRbacProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    dbService = moduleRef.get(DatabaseService);
    passwordHashService = moduleRef.get(PasswordHashService);
    rateLimitService = moduleRef.get(AuthRateLimitService);
    authMailService = moduleRef.get(AuthMailService);

    jest
      .spyOn(authMailService, 'sendVerificationOtp')
      .mockImplementation((params) => {
        sentOtps.set(params.toEmail, params.code);
        return Promise.resolve();
      });

    jest
      .spyOn(authMailService, 'sendPasswordResetToken')
      .mockImplementation((params) => {
        sentResetTokens.set(params.toEmail, params.token);
        return Promise.resolve();
      });
  });

  beforeEach(() => {
    rateLimitService.resetAll();
  });

  afterAll(async () => {
    await app.close();
  });

  it('executes full passenger register, verify, login, rotation, replay detection, password change/reset, and logout', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 8);
    const email = `pax-${suffix}@busticket.test`;
    const localPhone = randomPhoneLocal();
    const expectedPhone = `+251${localPhone.slice(1)}`;

    const regRes = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Abebe Kebede',
        email,
        phone: localPhone,
        password: 'Password#123',
        preferredLanguage: 'am',
      })
      .expect(201);

    const regBody = regRes.body as {
      userId: string;
      verificationRequired: boolean;
    };
    expect(regBody.verificationRequired).toBe(true);

    // Duplicate registration using canonical +251 format must return 409 ACCOUNT_EXISTS (BR-001)
    const dupRes = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Abebe Duplicate',
        email: `other-${suffix}@busticket.test`,
        phone: expectedPhone,
        password: 'Password#123',
      })
      .expect(409);
    expect((dupRes.body as ErrorResponseBody).error.code).toBe(
      'ACCOUNT_EXISTS',
    );

    // Unverified login must fail
    await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: localPhone, password: 'Password#123' })
      .expect(403);

    // Verify OTP
    const otp = sentOtps.get(email);
    expect(otp).toMatch(/^\d{6}$/);

    await request(server)
      .post('/api/v1/auth/verify')
      .send({ identifier: localPhone, code: '000000' })
      .expect(400);

    const verifyRes = await request(server)
      .post('/api/v1/auth/verify')
      .send({ identifier: email, code: otp })
      .expect(200);
    expect(verifyRes.body).toEqual({ verified: true, status: 'ACTIVE' });

    // Login using normalized phone
    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: localPhone, password: 'Password#123' })
      .expect(200);
    const loginBody = loginRes.body as AuthTokenResponseDto;
    expect(loginBody.expiresInSeconds).toBe(900);
    expect(loginBody.user.role).toBe('PASSENGER');
    expect(loginBody.user.preferredLanguage).toBe('am');

    // Rotate refresh token
    const refreshRes = await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: loginBody.refreshToken })
      .expect(200);
    const rotatedBody = refreshRes.body as AuthTokenResponseDto;
    expect(rotatedBody.refreshToken).not.toBe(loginBody.refreshToken);

    // Replaying the already-used refresh token must fail and revoke the token family
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: loginBody.refreshToken })
      .expect(401);

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotatedBody.refreshToken })
      .expect(401);

    const reuseAudit = await dbService.db
      .selectFrom('audit_logs')
      .select(['id', 'action_type'])
      .where('actor_id', '=', regBody.userId)
      .where('action_type', '=', 'REFRESH_TOKEN_REUSE_DETECTED')
      .executeTakeFirst();
    expect(reuseAudit).toBeDefined();

    // Verify wrong OTP attempt count incremented in DB before valid verify succeeded
    const verifTokenRow = await dbService.db
      .selectFrom('verification_tokens')
      .select(['attempt_count', 'used_at_utc'])
      .where('user_id', '=', regBody.userId)
      .where('purpose', '=', 'ACCOUNT_VERIFICATION')
      .executeTakeFirstOrThrow();
    expect(verifTokenRow.attempt_count).toBe(1);
    expect(verifTokenRow.used_at_utc).not.toBeNull();

    // Re-login and test password change revoking active refresh tokens
    const login2Res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: 'Password#123' })
      .expect(200);
    const session2 = login2Res.body as AuthTokenResponseDto;

    await request(server)
      .patch('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${session2.accessToken}`)
      .send({
        currentPassword: 'Password#123',
        newPassword: 'UpdatedPass#456',
      })
      .expect(200);

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session2.refreshToken })
      .expect(401);

    // Forgot + reset password flow
    await request(server)
      .post('/api/v1/auth/password/forgot')
      .send({ identifier: email })
      .expect(202);

    const resetToken = sentResetTokens.get(email);
    expect(typeof resetToken).toBe('string');

    await request(server)
      .post('/api/v1/auth/password/reset')
      .send({
        identifier: email,
        token: resetToken,
        newPassword: 'ResetPass#789',
      })
      .expect(200);

    const login3Res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: 'ResetPass#789' })
      .expect(200);
    const session3 = login3Res.body as AuthTokenResponseDto;

    // Logout revokes active refresh token
    await request(server)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${session3.accessToken}`)
      .send({ refreshToken: session3.refreshToken })
      .expect(204);

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session3.refreshToken })
      .expect(401);
  });

  it('enforces immediate staff token revocation on deactivation (FR-018) and tenant isolation (BR-005)', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 8);
    const passwordHash = await passwordHashService.hash('Operator#2026');

    const opA = await dbService.db
      .insertInto('operators')
      .values({
        legal_name: `Selam Line ${suffix}`,
        license_number: `LIC-A-${suffix}`,
        contact_email: `opa-${suffix}@bte.test`,
        contact_phone: randomPhoneLocal(),
        status: 'APPROVED',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const opB = await dbService.db
      .insertInto('operators')
      .values({
        legal_name: `Abay Line ${suffix}`,
        license_number: `LIC-B-${suffix}`,
        contact_email: `opb-${suffix}@bte.test`,
        contact_phone: randomPhoneLocal(),
        status: 'APPROVED',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const staffEmail = `staff-${suffix}@bte.test`;
    const staffUser = await dbService.db
      .insertInto('users')
      .values({
        operator_id: opA.id,
        full_name: 'Dawit Verifier',
        email: staffEmail,
        phone_number: `+2519${String(randomInt(10_000_000, 99_999_999))}`,
        password_hash: passwordHash,
        role: 'OPERATOR_STAFF',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: staffEmail, password: 'Operator#2026' })
      .expect(200);
    const tokens = loginRes.body as AuthTokenResponseDto;

    // Role guard rejects OPERATOR_STAFF on SYSTEM_ADMIN route
    const roleErr = await request(server)
      .get('/api/v1/test-rbac-probe/admin-only')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);
    expect((roleErr.body as ErrorResponseBody).error.code).toBe(
      'FORBIDDEN_ROLE',
    );

    // TenantIsolationGuard derives JWT operatorId and blocks cross-tenant spoofing
    const okTenant = await request(server)
      .post('/api/v1/test-rbac-probe/tenant-data')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({})
      .expect(201);
    expect(okTenant.body).toEqual({ operatorId: opA.id, receivedKeys: 0 });

    const spoofRes = await request(server)
      .post(`/api/v1/test-rbac-probe/tenant-data?operatorId=${opB.id}`)
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ operatorId: opB.id })
      .expect(403);
    expect((spoofRes.body as ErrorResponseBody).error.code).toBe(
      'CROSS_TENANT_ACCESS',
    );

    // Deactivate staff -> both active JWT and refresh token are rejected immediately (FR-018)
    await dbService.db
      .updateTable('users')
      .set({ status: 'INACTIVE' })
      .where('id', '=', staffUser.id)
      .execute();

    await request(server)
      .post('/api/v1/test-rbac-probe/tenant-data')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({})
      .expect(403);

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(403);
  });

  it('blocks PENDING_APPROVAL operators (BR-004) while permitting SUSPENDED operator logins (BR-008)', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 8);
    const passwordHash = await passwordHashService.hash('Manager#2026');

    const pendingOp = await dbService.db
      .insertInto('operators')
      .values({
        legal_name: `Pending Bus ${suffix}`,
        license_number: `LIC-P-${suffix}`,
        contact_email: `pending-${suffix}@bte.test`,
        contact_phone: randomPhoneLocal(),
        status: 'PENDING_APPROVAL',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const suspendedOp = await dbService.db
      .insertInto('operators')
      .values({
        legal_name: `Suspended Bus ${suffix}`,
        license_number: `LIC-S-${suffix}`,
        contact_email: `susp-${suffix}@bte.test`,
        contact_phone: randomPhoneLocal(),
        status: 'SUSPENDED',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    const pendingEmail = `pmgr-${suffix}@bte.test`;
    const suspendedEmail = `smgr-${suffix}@bte.test`;

    await dbService.db
      .insertInto('users')
      .values([
        {
          operator_id: pendingOp.id,
          full_name: 'Pending Manager',
          email: pendingEmail,
          phone_number: `+2519${String(randomInt(10_000_000, 99_999_999))}`,
          password_hash: passwordHash,
          role: 'OPERATOR_MANAGER',
          status: 'ACTIVE',
          preferred_language: 'en',
        },
        {
          operator_id: suspendedOp.id,
          full_name: 'Suspended Manager',
          email: suspendedEmail,
          phone_number: `+2519${String(randomInt(10_000_000, 99_999_999))}`,
          password_hash: passwordHash,
          role: 'OPERATOR_MANAGER',
          status: 'ACTIVE',
          preferred_language: 'en',
        },
      ])
      .execute();

    const pendingRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: pendingEmail, password: 'Manager#2026' })
      .expect(403);
    expect((pendingRes.body as ErrorResponseBody).error.code).toBe(
      'OPERATOR_NOT_APPROVED',
    );

    const suspendedRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: suspendedEmail, password: 'Manager#2026' })
      .expect(200);
    const suspendedTokens = suspendedRes.body as AuthTokenResponseDto;

    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: suspendedTokens.refreshToken })
      .expect(200);
  });

  it('throttles login bursts with 429 and appends immutable FAILED_LOGIN_BURST audit log (FR-099, FR-102)', async () => {
    const server = app.getHttpServer() as App;
    const suffix = randomUUID().slice(0, 8);
    const email = `burst-${suffix}@bte.test`;
    const passwordHash = await passwordHashService.hash('Correct#2026');

    const user = await dbService.db
      .insertInto('users')
      .values({
        operator_id: null,
        full_name: 'Burst Target',
        email,
        phone_number: `+2519${String(randomInt(10_000_000, 99_999_999))}`,
        password_hash: passwordHash,
        role: 'PASSENGER',
        status: 'ACTIVE',
        preferred_language: 'en',
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();

    for (let i = 0; i < 10; i += 1) {
      await request(server)
        .post('/api/v1/auth/login')
        .send({ identifier: email, password: 'WrongPassword' })
        .expect(401);
    }

    const burstRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: 'WrongPassword' })
      .expect(429);
    expect((burstRes.body as ErrorResponseBody).error.code).toBe(
      'RATE_LIMIT_EXCEEDED',
    );

    const auditEntry = await dbService.db
      .selectFrom('audit_logs')
      .select(['id', 'action_type', 'actor_id'])
      .where('actor_id', '=', user.id)
      .where('action_type', '=', 'FAILED_LOGIN_BURST')
      .executeTakeFirst();

    expect(auditEntry).toBeDefined();

    // Verify PostgreSQL trg_audit_logs_immutable prevents UPDATE and DELETE
    await expect(
      dbService.pool.query(
        'UPDATE audit_logs SET action_type = $1 WHERE id = $2',
        ['TAMPERED', auditEntry!.id],
      ),
    ).rejects.toThrow(/append-only/i);

    await expect(
      dbService.pool.query('DELETE FROM audit_logs WHERE id = $1', [
        auditEntry!.id,
      ]),
    ).rejects.toThrow(/append-only/i);
  });
});
