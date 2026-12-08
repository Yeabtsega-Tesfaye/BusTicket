---
trigger: glob
globs: "**/apps/backend/**/*.ts, **/apps/backend/**/*.sql, **/docker-compose.yml"
description: "NestJS, TypeScript, PostgreSQL, OpenAPI, and security implementation standards for BusTicket Ethiopia backend."
---

# Backend Implementation Rules (NestJS + PostgreSQL)

## Contract & Schema Fidelity
- Match every route path, HTTP method, query parameter, status code, and JSON field name in `docs/api/openapi_v1.yaml` under URI prefix `/api/v1`.
- Treat `docs/database/physical_postgresql_schema.sql` as the authoritative schema baseline. Never invent undocumented columns or silent schema changes without flagging them first.
- Decorate all DTOs with `class-validator` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) and `@nestjs/swagger` so runtime OpenAPI matches `openapi_v1.yaml`.

## Canonical Error Handling
- Route all errors through a single global `HttpExceptionFilter` returning the exact envelope from `openapi_v1.yaml`:
  `{ success: false, error: { statusCode, code, message, details? }, meta: { timestampUtc, path, requestId } }`.
- Localize `error.message` using `Accept-Language` (`en` | `am`). Never expose stack traces, SQL errors, or secrets in responses or logs.

## Security, Auth & Multi-Tenancy
- Hash passwords with Argon2id (or bcrypt cost >= 12).
- Issue short-lived JWT access tokens (`<= 15m`) carrying `{ sub, role, operatorId }` and server-tracked rotating refresh tokens; revoke refresh tokens immediately on logout and staff deactivation (`FR-018`).
- Enforce `JwtAuthGuard` → `RolesGuard` → `TenantIsolationGuard` on all protected routes. Always filter operator queries by `req.user.operatorId`.
- Apply rate limiting (`<= 10 req/min`) on `/auth/login`, `/auth/register`, `/auth/verify`, and password recovery routes; log `FAILED_LOGIN_BURST` to `audit_logs`.
- Never log or persist card numbers, CVVs, or mobile-money PINs.

## Concurrency, Payments & Crypto
- Acquire row locks in deterministic sorted order (`ORDER BY seat_label FOR UPDATE`) during seat holds, booking confirmation, cancellation, and online ticket verification.
- Capture raw request body for `POST /api/v1/webhooks/chapa` to validate `x-chapa-signature` via `crypto.timingSafeEqual`, enforce `tx_ref` idempotency, then perform server-to-server Chapa verification before mutating booking/seat state.
- Sign ticket QR payloads with backend-only Ed25519 private keys; expose only the public key in `GET /api/v1/offline/trips/{tripId}/package` alongside privacy-minimized boarding fields (no passenger emails, phone numbers, or payment data).
- Write `audit_logs` rows inside the same PostgreSQL transaction as critical domain mutations.
- Dispatch FCM and Email notifications asynchronously with up to 3 exponential-backoff retries; keep external HTTP calls outside open PostgreSQL row locks.

## Required Automated Tests
- Write integration tests against Docker PostgreSQL for:
  1. 100 concurrent seat-hold requests for the same seat → 1 success, 99 `409 Conflict` (`NFR-027`).
  2. Cross-tenant isolation across operator endpoints (`BR-005`).
  3. 10x replay of identical Chapa webhooks and offline sync batches (`NFR-012`).
  4. Late verified payment after hold expiry → `RECONCILIATION_REQUIRED` + 100% refund without displacing new seat owner (`FR-061`).