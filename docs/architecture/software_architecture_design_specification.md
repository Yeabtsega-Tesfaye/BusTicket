# BusTicket Ethiopia — Software Architecture Design Specification

**Document ID:** BTE-SAD-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`), BTE-UCM-1.0, BTE-ADD-1.0, BTE-CD-1.0, and BTE-DBM-1.0.

---

## 1. System Context Diagram

The System Context Diagram defines the boundary of **BusTicket Ethiopia**, illustrating the five human user roles, the automated time scheduler, the three client applications, the centralized backend platform, and the three external service providers.

```plantuml
@startuml BTE_System_Context
skinparam shadowing false
skinparam roundcorner 10
skinparam RectangleBackgroundColor #F8FAFC
skinparam RectangleBorderColor #334155
skinparam ActorBorderColor #1E293B
skinparam ArrowColor #334155

title BusTicket Ethiopia — System Context Diagram

actor "Guest\n(Unregistered)" as Guest
actor "Passenger\n(Android 8.0+)" as Passenger
actor "Operator Manager" as OpMgr
actor "Operator Staff\n(Terminal Verifier)" as OpStaff
actor "System Administrator" as SysAdmin
actor "System Scheduler\n(Cron / Time)" as Cron

rectangle "BusTicket Ethiopia Platform" as Platform #EEF2FF {
  rectangle "Passenger Mobile App\n(Flutter / Android / SQLite\nEN & AM + TalkBack)" as MobileApp
  rectangle "Operator Web Dashboard\n(PWA / WebRTC Camera\nService Worker + IndexedDB)" as OpWeb
  rectangle "Administrator Web Dashboard\n(Web SPA / WCAG 2.1 AA)" as AdminWeb
  rectangle "BusTicket Ethiopia Backend\n(NestJS Modular Monolith\n+ PostgreSQL 15+)" as Backend
}

cloud "External Services" as Ext #FFFBEB {
  rectangle "Chapa Payment Gateway\n(Sandbox REST API + Webhooks)" as Chapa
  rectangle "Firebase Cloud Messaging\n(FCM Push Delivery)" as FCM
  rectangle "SMTP / Transactional\nEmail Sandbox" as Email
}

Guest --> MobileApp : Search direct trips,\nregister account
Guest --> OpWeb : Submit operator\nonboarding request
Passenger --> MobileApp : Search, hold 1-5 seats, book,\npay, view offline QR tickets, cancel
OpMgr --> OpWeb : Manage fleet, routes, trips,\nstaff, conflicts, CSV/PDF reports
OpStaff --> OpWeb : Download trip manifests,\nscan QR online/offline, sync logs
SysAdmin --> AdminWeb : Approve operators, manage\nlocations, policies, audits
Cron --> Backend : Trigger hold expirations,\nticket expirations, retries

MobileApp --> Backend : HTTPS REST API (JSON / JWT)
OpWeb --> Backend : HTTPS REST API (JSON / JWT)
AdminWeb --> Backend : HTTPS REST API (JSON / JWT)

MobileApp ..> Chapa : Hosted Checkout UI\n(No local card storage)
Backend --> Chapa : Initialize payment,\nserver-to-server verify, refund
Chapa --> Backend : Signed HMAC Webhook\n(Async payment status)
Backend --> FCM : Async push notifications (EN/AM)
FCM ..> MobileApp : Deliver push alerts
Backend --> Email : Async transactional emails (EN/AM)
@enduml
```

---

## 2. High-Level Architecture Diagram

BusTicket Ethiopia adopts a **layered, client-server Modular Monolith** architecture fronted by a TLS-terminating reverse proxy and backed by a single ACID **PostgreSQL 15+** database. Client applications maintain local persistence strictly where required by domain offline requirements: **SQLite** on Android for offline ticket viewing (`FR-065`) and **IndexedDB + Service Worker** in the Operator PWA for disconnected boarding verification (`FR-074`–`FR-079`, `NFR-030`).

```plantuml
@startuml BTE_High_Level_Architecture
skinparam shadowing false
skinparam roundcorner 8
skinparam packageStyle rectangle
skinparam ComponentBackgroundColor #F8FAFC
skinparam ComponentBorderColor #334155
skinparam ArrowColor #334155

title BusTicket Ethiopia — High-Level Software Architecture

package "Presentation & Client Tier" {
  package "Passenger Mobile App (Flutter / Dart / Material 3)" as FlutterPkg #EFF6FF {
    [BLoC State Layer] as Bloc
    [Bilingual L10n (EN/AM)\n& TalkBack Semantics] as L10n
    [SQLite Local Store\n(Cached Tickets & Prefs)] as Sqlite
    [HTTP Client + JWT Interceptor] as MobHttp
    Bloc --> L10n
    Bloc --> Sqlite
    Bloc --> MobHttp
  }

  package "Operator Web Dashboard (React TS PWA)" as OpWebPkg #ECFDF5 {
    [Fleet, Trip, Conflict &\nReport Views (WCAG AA)] as OpUI
    [WebRTC QR Camera\n& Manual ID Scanner] as Scanner
    [Local Ed25519 Verifier\n(Public Key Only)] as LocalVerify
    [Service Worker\n(App Shell Cache)] as SW
    [IndexedDB Store\n(Manifests & PENDING_SYNC)] as IDB
    OpUI --> Scanner
    Scanner --> LocalVerify
    LocalVerify --> IDB
    SW ..> OpUI : Offline assets
  }

  package "Administrator Web Dashboard (React TS SPA)" as AdminPkg #FEFCE8 {
    [Governance, Reconciliation,\nPolicy & Audit UI (WCAG AA)] as AdminUI
  }
}

package "Edge & Security Tier" {
  [Reverse Proxy / TLS 1.2+\nRate Limiter & CORS Policy] as Proxy
}

package "Application Tier — NestJS Modular Monolith (Node.js / TypeScript)" as NestPkg #F5F3FF {
  [API Layer: REST Controllers,\nDTO Validation, OpenAPI 3.0] as ApiLayer
  [Cross-Cutting Guards:\nJWT Auth, RBAC, Tenant Isolation,\nAudit Interceptor] as Guards

  package "Core Domain Services" {
    [Auth & Identity] as SvcAuth
    [Fleet, Route & Trip\nManagement] as SvcTransport
    [Atomic Seat Locking\n& Multi-Passenger Booking] as SvcBooking
    [Payment & Tiered\nRefund Engine] as SvcPayment
    [Ed25519 Ticket Issuance\n& Online Verification] as SvcTicket
    [Offline Manifest Packager\n& Sync Conflict Engine] as SvcSync
    [Reporting & Governance] as SvcReport
  }

  package "Asynchronous & Scheduled Workers" {
    [Cron Scheduler\n(Hold Expiry & Trip Completion)] as Scheduler
    [Outbox Notification Worker\n(3x Exponential Backoff)] as NotifWorker
  }

  ApiLayer --> Guards
  Guards --> SvcAuth
  Guards --> SvcTransport
  Guards --> SvcBooking
  Guards --> SvcPayment
  Guards --> SvcTicket
  Guards --> SvcSync
  Guards --> SvcReport
  Scheduler --> SvcBooking
  Scheduler --> SvcTicket
  SvcBooking ..> NotifWorker : Enqueue events
  SvcPayment ..> NotifWorker : Enqueue events
  SvcTransport ..> NotifWorker : Enqueue events
}

package "Data Persistence Tier" {
  database "PostgreSQL 15+\n(ACID, Row-Level Locks,\nComposite Tenant FKs,\nImmutable Triggers)" as PG
}

package "External Providers" {
  [Chapa Sandbox API] as ExtChapa
  [Firebase Cloud Messaging] as ExtFCM
  [SMTP / Email Sandbox] as ExtEmail
}

MobHttp --> Proxy : HTTPS
OpUI --> Proxy : HTTPS
AdminUI --> Proxy : HTTPS
ExtChapa --> Proxy : Signed Webhook (HTTPS)
Proxy --> ApiLayer

SvcAuth --> PG
SvcTransport --> PG
SvcBooking --> PG
SvcPayment --> PG
SvcTicket --> PG
SvcSync --> PG
SvcReport --> PG
NotifWorker --> PG

SvcPayment --> ExtChapa : Init / Verify / Refund
NotifWorker --> ExtFCM : Push Alerts
NotifWorker --> ExtEmail : Transactional Email
@enduml
```

---

## 3. Backend Component Diagram and NestJS Module Architecture

The NestJS backend is structured into **18 cohesive domain modules** following strict unidirectional dependency boundaries. Cross-module side effects (notifications and audit trail recording) use an internal **Domain Event Bus / Transactional Outbox** pattern to eliminate circular dependencies while preserving ACID consistency inside PostgreSQL.

```plantuml
@startuml BTE_Backend_Components
skinparam shadowing false
skinparam roundcorner 6
skinparam ComponentBackgroundColor #F8FAFC
skinparam ComponentBorderColor #334155
skinparam ArrowColor #334155

title BusTicket Ethiopia — NestJS Backend Component Diagram

package "Shared Kernel & Cross-Cutting Infrastructure" #F1F5F9 {
  [Config & Crypto\n(Ed25519 Keys, JWT)] as CoreInfra
  [DatabaseModule\n(PostgreSQL Pool & Tx Manager)] as DbMod
  [AuditModule\n(Global Append-Only Logger)] as AuditMod
  [NotificationsModule\n(Outbox Worker: FCM + SMTP)] as NotifMod
}

package "Identity & Governance Modules" #EFF6FF {
  [AuthModule] as AuthMod
  [UsersModule] as UsersMod
  [OperatorsModule] as OpMod
  [StaffModule] as StaffMod
  [AdminModule] as AdminMod
}

package "Transportation & Inventory Modules" #ECFDF5 {
  [LocationsModule] as LocMod
  [BusesModule] as BusMod
  [RoutesModule] as RouteMod
  [TripsModule] as TripMod
  [SeatInventoryModule] as SeatMod
}

package "Booking, Payment & Ticketing Modules" #FFF7ED {
  [BookingsModule] as BkgMod
  [PaymentsModule] as PayMod
  [TicketsModule] as TktMod
  [VerificationModule] as VerifMod
  [OfflineSyncModule] as SyncMod
}

package "Analytics Module" #FEFCE8 {
  [ReportsModule] as RepMod
}

AuthMod --> UsersMod
AuthMod --> OpMod
StaffMod --> UsersMod
StaffMod --> OpMod
AdminMod --> OpMod
AdminMod --> UsersMod

RouteMod --> LocMod
RouteMod --> OpMod
BusMod --> OpMod
TripMod --> RouteMod
TripMod --> BusMod
TripMod --> SeatMod

SeatMod --> TripMod
SeatMod --> AdminMod : Read policy config
BkgMod --> SeatMod
BkgMod --> TripMod
BkgMod --> AdminMod : Read policy config

PayMod --> BkgMod
PayMod --> TktMod : Issue tickets on confirm
TktMod --> CoreInfra : Ed25519 private signing
VerifMod --> TktMod
VerifMod --> StaffMod : Check trip assignment
SyncMod --> TktMod
SyncMod --> VerifMod
SyncMod --> StaffMod

RepMod --> BkgMod
RepMod --> PayMod
RepMod --> TripMod

BkgMod ..> NotifMod
PayMod ..> NotifMod
TripMod ..> NotifMod
AdminMod ..> AuditMod
OpMod ..> AuditMod
PayMod ..> AuditMod
SyncMod ..> AuditMod
AuthMod ..> AuditMod
@enduml
```

### Detailed NestJS Module Catalog

| Module | Primary Responsibility | Dependencies | Main Services & Controllers | Database Entities | Key Exposed REST APIs |
|---|---|---|---|---|---|
| **`AuthModule`** | Registration, credential login, JWT access ($\le 15\text{m}$) & refresh rotation, logout revocation, password reset/change, RBAC & Tenant Guards, rate limiting. | `UsersModule`, `OperatorsModule`, `AuditModule`, `NotificationsModule` | `AuthService`, `TokenService`, `JwtAuthGuard`, `RolesGuard`, `TenantGuard`; `AuthController` | `users`, `refresh_tokens`, `verification_tokens` | `POST /auth/register`, `POST /auth/verify`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password/forgot`, `POST /auth/password/reset`, `PATCH /auth/password/change` |
| **`UsersModule`** | Passenger profile CRUD, `en`/`am` language persistence, FCM device token updates, admin passenger suspension/reactivation. | `DatabaseModule`, `AuditModule` | `UsersService`, `PassengerProfileService`; `PassengerProfileController` | `users`, `passenger_profiles` | `GET /passengers/me`, `PATCH /passengers/me`, `GET /passengers/me/bookings` |
| **`OperatorsModule`** | Prospective operator registration, company profile management, operator status queries (`APPROVED`, `SUSPENDED`). | `DatabaseModule`, `AuditModule`, `NotificationsModule` | `OperatorsService`; `OperatorsController` | `operators` | `POST /operators/register`, `GET /operator/profile`, `PATCH /operator/profile` |
| **`StaffModule`** | Operator Staff CRUD, immediate token revocation upon deactivation, assigning/unassigning staff to scheduled trips. | `UsersModule`, `OperatorsModule`, `TripsModule`, `AuditModule` | `StaffService`, `StaffAssignmentService`; `StaffController` | `users`, `refresh_tokens`, `staff_trip_assignments` | `GET/POST /operator/staff`, `PATCH /operator/staff/:staffId`, `POST /operator/trips/:tripId/staff-assignments`, `DELETE /operator/trips/:tripId/staff-assignments/:staffId` |
| **`LocationsModule`** | Admin CRUD & soft-deactivation of standardized bilingual (`name_en`, `name_am`, `terminal_name_en`, `terminal_name_am`) Ethiopian cities/terminals; public active list. | `DatabaseModule`, `AuditModule` | `LocationsService`; `LocationsController`, `AdminLocationsController` | `locations` | `GET /locations`, `POST /admin/locations`, `PATCH /admin/locations/:locationId` |
| **`BusesModule`** | Operator bus registration (unique plate), status updates with active-trip guard, grid seat-layout configuration and booking-lock protection. | `OperatorsModule`, `DatabaseModule` | `BusesService`, `SeatLayoutService`; `BusesController` | `buses`, `bus_seat_templates` | `GET/POST /operator/buses`, `PATCH /operator/buses/:busId`, `PUT/GET /operator/buses/:busId/seat-layout` |
| **`RoutesModule`** | Direct point-to-point route creation (`origin != dest`), duplicate active route prevention, deactivation lock when active future trips exist. | `LocationsModule`, `OperatorsModule` | `RoutesService`; `RoutesController` | `direct_routes` | `GET/POST /operator/routes`, `PATCH /operator/routes/:routeId` |
| **`TripsModule`** | Trip creation (`DRAFT`/`PUBLISHED`), schedule/bus-overlap checks, publishing, rescheduling/compatible bus swap, cascading trip cancellation, live manifest, public direct trip search/filter/sort. | `RoutesModule`, `BusesModule`, `SeatInventoryModule`, `NotificationsModule`, `AuditModule` | `TripsService`, `TripSearchService`, `TripCancellationService`; `OperatorTripsController`, `PublicTripsController` | `trips`, `direct_routes`, `buses`, `operators` | `GET /trips/search`, `POST /operator/trips`, `PATCH /operator/trips/:tripId`, `PATCH /operator/trips/:tripId/publish`, `POST /operator/trips/:tripId/cancel`, `GET /operator/trips/:tripId/manifest` |
| **`SeatInventoryModule`** | Trip seat initialization from bus template, live seat map retrieval, atomic `SELECT ... FOR UPDATE` 10-min seat holds ($1$–$5$ seats), manual hold release, scheduled expired-hold release (`@Cron`). | `TripsModule`, `AdminModule`, `DatabaseModule` | `SeatInventoryService`, `SeatHoldService`, `HoldExpirationScheduler`; `SeatsController` | `trip_seat_inventory`, `seat_holds` | `GET /trips/:tripId/seats`, `POST /trips/:tripId/holds`, `GET/DELETE /holds/:holdId` |
| **`BookingsModule`** | Multi-passenger traveler-seat binding, `PENDING_PAYMENT` parent booking creation, passenger booking history, full-booking passenger cancellation ($\ge 24\text{h}$). | `SeatInventoryModule`, `TripsModule`, `AdminModule`, `NotificationsModule` | `BookingsService`, `BookingCancellationService`; `BookingsController` | `bookings`, `booking_passengers` | `POST /bookings`, `GET /bookings/:bookingId`, `POST /bookings/:bookingId/cancel`, `GET /bookings/:bookingId/refunds` |
| **`PaymentsModule`** | Chapa Sandbox checkout initialization, HMAC webhook signature validation, server-to-server verification, idempotency, atomic booking confirmation, late-payment `RECONCILIATION_REQUIRED` handling, tiered $100\%$/$80\%$ refund workflow. | `BookingsModule`, `TicketsModule`, `NotificationsModule`, `AuditModule` | `PaymentsService`, `ChapaGatewayClient`, `WebhookService`, `RefundsService`; `PaymentsController`, `WebhooksController` | `payment_transactions`, `refund_transactions` | `POST /payments/initiate`, `POST /webhooks/chapa`, `GET /payments/:txRef/status`, `POST /admin/refunds/:refundId/complete` |
| **`TicketsModule`** | Atomic generation of $1$ `ACTIVE` e-ticket per `BookingPassenger`, compact QR payload construction, Ed25519 asymmetric signing, passenger ticket listing, automatic trip-completion expiration (`@Cron`). | `CoreInfra`, `DatabaseModule` | `TicketsService`, `QrCryptoService`, `TicketExpirationScheduler`; `TicketsController` | `electronic_tickets` | `GET /bookings/:bookingId/tickets`, `GET /tickets/:ticketId` |
| **`VerificationModule`** | Real-time online QR & manual `ticket_code` verification (`ACTIVE` $\rightarrow$ `USED`), signature/trip/operator/staff checks, verification attempt logging. | `TicketsModule`, `StaffModule`, `DatabaseModule` | `OnlineVerificationService`; `VerificationController` | `electronic_tickets`, `ticket_verification_logs` | `GET /verification/assigned-trips`, `POST /verification/trips/:tripId/verify` |
| **`OfflineSyncModule`** | Scoped minimized manifest + public verification key export, idempotent `log_uuid` batch upload reconciliation, non-destructive `DUPLICATE_CONFLICT`/`CANCELLED_CONFLICT` detection, Operator Manager conflict resolution (`OD-008`). | `TicketsModule`, `VerificationModule`, `StaffModule`, `AuditModule` | `OfflinePackageService`, `OfflineSyncService`, `ConflictResolutionService`; `OfflineSyncController` | `offline_sync_packages`, `offline_verification_records`, `sync_conflict_records` | `GET /offline/trips/:tripId/package`, `POST /offline/sync-logs`, `GET /operator/sync-conflicts`, `PATCH /operator/sync-conflicts/:conflictId/resolve` |
| **`NotificationsModule`** | Transactional outbox consumption, bilingual (`en`/`am`) message rendering (zero PII/secrets in lock-screen payloads), asynchronous FCM + SMTP dispatch, up to $3\times$ exponential retry. | `UsersModule`, `DatabaseModule` | `NotificationsService`, `NotificationDispatcherWorker`, `FcmProvider`, `SmtpEmailProvider`; `NotificationsController` | `notification_records` | `GET /notifications`, `PATCH /notifications/:notificationId/read` |
| **`ReportsModule`** | Tenant-isolated Operator operational/financial reports (gross, refunded, net ETB, occupancy %), CSV/PDF export, Platform-wide Admin comparative reports. | `BookingsModule`, `PaymentsModule`, `TripsModule` | `OperatorReportsService`, `PlatformReportsService`, `ReportExportService`; `ReportsController` | Read-only aggregations across `bookings`, `payment_transactions`, `refund_transactions`, `trips` | `GET /operator/reports/summary`, `GET /operator/reports/export?format=csv\|pdf`, `GET /admin/reports/platform` |
| **`AdminModule`** | Platform KPI dashboard, operator approval/rejection/suspension, passenger/admin account governance, cross-operator reconciliation monitor, platform policy configuration (`OD-001`–`OD-005`). | `OperatorsModule`, `UsersModule`, `PaymentsModule`, `AuditModule` | `AdminGovernanceService`, `PlatformPolicyService`; `AdminController` | `platform_policy_configs`, `operators`, `users`, `payment_transactions` | `GET /admin/dashboard/overview`, `GET /admin/operators`, `POST /admin/operators/:operatorId/review`, `PATCH /admin/operators/:operatorId/status`, `GET/PATCH /admin/passengers*`, `GET/PATCH /admin/policies`, `GET /admin/transactions`, `GET/POST/PATCH /admin/users*` |
| **`AuditModule`** | Global interceptor/service appending structured immutable audit events (`actor_id`, `role`, `operator_id`, `ip_address`, `change_metadata`) and Admin audit search/filtering. | `DatabaseModule` | `AuditService`, `AuditLogInterceptor`; `AdminAuditController` | `audit_logs` | `GET /admin/audit-logs` *(strictly read-only; zero PUT/DELETE routes)* |

---

## 4. Deployment Diagram

The deployment topology satisfies `NFR-023` (stateless API tier capable of horizontal scaling behind a load balancer) and `NFR-013` (automated daily PostgreSQL logical backups) while remaining pragmatic for a 4-week academic pilot deployment.

```plantuml
@startuml BTE_Deployment_Diagram
skinparam shadowing false
skinparam roundcorner 8
skinparam NodeBackgroundColor #F8FAFC
skinparam NodeBorderColor #334155
skinparam ArrowColor #334155

title BusTicket Ethiopia — Deployment Diagram

node "Passenger Android Device\n(Android 8.0+ / API 26)" as AndroidNode {
  artifact "BusTicket Ethiopia APK\n(Flutter / Dart / Material 3)" as FlutterApk
  database "Local SQLite DB\n(Offline E-Tickets & Prefs)" as MobileSqlite
  FlutterApk --> MobileSqlite
}

node "Operator Staff / Manager Device\n(Desktop / Tablet / Smartphone Browser)" as OpBrowserNode {
  component "Modern Browser\n(Chrome / Firefox / Edge)" as OpBrowser {
    artifact "Operator Web PWA\n(React TS + Service Worker)" as OpPwa
    database "IndexedDB\n(Trip Manifests, Public Key,\nPENDING_SYNC Logs)" as OpIdb
    [WebRTC Camera API] as CamApi
    OpPwa --> OpIdb
    OpPwa --> CamApi
  }
}

node "Administrator Workstation\n(Desktop Browser)" as AdminBrowserNode {
  artifact "Admin Web Dashboard SPA\n(React TS)" as AdminSpa
}

cloud "Application Hosting Environment (Linux / Docker)" as CloudEnv #EEF2FF {
  node "Edge Reverse Proxy\n(Nginx / Caddy)" as NginxNode {
    [TLS 1.2+ Termination\nHTTP->HTTPS Redirect\nStatic SPA/PWA Hosting] as Nginx
  }

  node "Stateless API Container(s)\n(Node.js 20 LTS)" as ApiNode {
    artifact "NestJS Backend API\n(TypeScript Modular Monolith)" as NestApi
    [Ed25519 Private Key\n(Env Secret / KMS)] as PrivKey
    NestApi --> PrivKey
  }

  node "Database Server\n(Managed PostgreSQL 15+)" as DbNode {
    database "busticket_ethiopia DB\n(ACID, Row Locks, Triggers)" as PgDb
    artifact "Daily pg_dump Backup\n(Encrypted Off-Host Storage)" as Backup
    PgDb ..> Backup : Automated daily
  }

  Nginx --> NestApi : Internal HTTP
  NestApi --> PgDb : TLS / Parameterized SQL (TCP 5432)
}

cloud "External Cloud Services" as ExtCloud #FFFBEB {
  node "Chapa Payment Gateway\n(Sandbox)" as ChapaNode
  node "Firebase Cloud Messaging\n(Google Play Services)" as FcmNode
  node "Transactional Email\n(SMTP Sandbox)" as SmtpNode
}

FlutterApk --> Nginx : HTTPS (TLS 1.2+ / REST)
OpPwa --> Nginx : HTTPS (TLS 1.2+ / REST)\n[Works Offline via SW+IDB]
AdminSpa --> Nginx : HTTPS (TLS 1.2+ / REST)
ChapaNode --> Nginx : Signed HTTPS Webhook

NestApi --> ChapaNode : HTTPS REST (Init / Verify / Refund)
NestApi --> FcmNode : HTTPS FCM HTTP v1 API
NestApi --> SmtpNode : STARTTLS / SMTPS
FcmNode ..> FlutterApk : Push Notification
@enduml
```

---

## 5. Security Architecture

Security controls are enforced in depth across client, transport, application, cryptographic, and database layers:

* **JWT Authentication & Refresh-Token Rotation (`FR-002`, `FR-003`, `NFR-002`):** Short-lived stateless JWT access tokens (TTL $\le 15$ minutes) carry `sub` (user ID), `role`, and `operatorId` claims signed with RS256/HS256 server secrets. Long-lived refresh tokens (e.g., $7$–$14$ days) are stored as SHA-256 hashes in `refresh_tokens`. Every refresh call rotates the token and revokes its predecessor; logout (`FR-003`) or staff deactivation (`FR-018`) sets `revoked_at_utc = NOW()`, immediately invalidating future token refreshes.
* **Role-Based Access Control (RBAC) (`FR-006`, `BR-003`, `BR-006`):** Global NestJS `JwtAuthGuard` and `RolesGuard` verify `@Roles(...)` metadata on $100\%$ of non-public routes. `SYSTEM_ADMIN` routes are strictly partitioned from operational ticket verification routes (`BR-006`), returning HTTP `401` (unauthenticated) or `403` (unauthorized).
* **Multi-Operator Tenant Isolation (`FR-014`, `BR-005`, `CD-04`):** Enforced via a **three-layer defense**:
  1. `TenantGuard` derives `operatorId` exclusively from the verified JWT payload—never trusting client-supplied `operator_id` parameters.
  2. Every operator-scoped repository query mandates `WHERE operator_id = :jwtOperatorId`.
  3. PostgreSQL composite foreign keys (`(bus_id, operator_id)`, `(route_id, operator_id)`, `(trip_id, operator_id)`) physically reject any cross-tenant mutation even in the presence of application defects.
* **API Input Validation & Hardening (`NFR-005`):** NestJS global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) rejects unexpected fields via strict `class-validator` DTOs. Parameterized SQL eliminates SQL injection, strict CORS allowlists restrict browser origins to deployed web dashboards, and `@nestjs/throttler` enforces rate limiting ($\le 10$ login attempts/minute per IP/account).
* **Transport Security (`NFR-003`, `NFR-026`):** Nginx/Caddy enforces HTTPS (TLS 1.2+) with automatic HTTP-to-HTTPS redirection and HSTS headers—also a browser prerequisite for `navigator.mediaDevices.getUserMedia` camera scanning.
* **Password Hashing (`NFR-001`):** Passwords are hashed using **Argon2id** (or bcrypt with cost factor $\ge 12$) with per-user salts; plaintext passwords never touch database columns, DTO serialization, or application logs.
* **Asymmetric QR Digital Signatures & Private Key Protection (`FR-066`, `NFR-004`):** Ticket QR payloads (`ticket_code|trip_id|operator_id|seat_label|issued_at`) are signed exclusively on the backend using **Ed25519**. The Ed25519 private signing key resides strictly in backend environment secrets/KMS (never committed to Git or bundled into web/mobile builds). Offline Operator PWAs receive only the Ed25519 **public verification key** (`publicKeyPem`), enabling tamper detection offline without compromising signing security.
* **Append-Only Audit Logging (`FR-099`–`FR-102`, `BR-073`):** Critical security, governance, financial, and reconciliation actions automatically write to `audit_logs`. Database trigger `trg_audit_logs_immutable` prohibits `UPDATE` and `DELETE`, and no mutation endpoints exist on the API.
* **Sensitive Information & PII Protection (`NFR-006`, `NFR-032`, `NFR-033`, `BR-070`):** Zero card numbers, CVVs, or mobile-money PINs ever enter BusTicket Ethiopia (handled entirely inside Chapa's hosted checkout). Server structured loggers redact `authorization`, `password`, `token`, and mask phone/email fields. Offline manifests exclude emails, full phone numbers, and payment data, and auto-purge $24$ hours post-departure once synced.

---

## 6. Offline-First Architecture (Operator PWA)

Because Ethiopian intercity bus terminals frequently experience congested or intermittent cellular connectivity (`ASM-06`, `NFR-015`), the Operator Web Dashboard implements a **Progressive Web Application (PWA)** offline-first verification pipeline.

```plantuml
@startuml BTE_Offline_Architecture
skinparam shadowing false
skinparam ArrowColor #334155
skinparam ParticipantBackgroundColor #F8FAFC
skinparam ParticipantBorderColor #334155

title BusTicket Ethiopia — Offline-First Verification & Sync Architecture

actor "Operator Staff" as Staff
participant "Operator Web PWA\n(SW + Camera + Verifier)" as PWA
database "Browser IndexedDB" as IDB
participant "NestJS Backend\n(OfflineSyncModule)" as API
database "PostgreSQL" as PG
actor "Operator Manager" as Mgr

== Phase 1: Online Preparation (Pre-Departure, After 1h Booking Cutoff) ==
Staff -> PWA : 1. Authenticate online (JWT) & select assigned trip
PWA -> API : 2. GET /operator/trips/{tripId}/offline-package
API -> PG : Verify ACTIVE staff, tenant scope & StaffTripAssignment
PG --> API : Minimized manifest (ticket_code, status, name, seat)
API --> PWA : Package JSON + Ed25519 Public Key + checksum
PWA -> IDB : 3. Store manifest, public key & purge_after_utc (+24h)
note right of PWA : Service Worker caches HTML/JS/CSS/WASM QR decoder

== Phase 2: Disconnected Boarding Operations ==
note over PWA, API : [Network Disconnected / Terminal Outage]
Staff -> PWA : 4. Scan passenger QR via WebRTC camera (or manual Ticket ID)
PWA -> IDB : Verify Ed25519 signature (cached public key),\ntrip_id match, manifest status, & local scan history
alt Valid & Not Yet Scanned on Device
  PWA -> IDB : 5. Persist record (log_uuid, device_id, staff_id,\nscanned_at_utc, VALID_OFFLINE, PENDING_SYNC)
  PWA --> Staff : Green VALID_OFFLINE + chime + increment unsynced badge
else Duplicate Local / Cancelled / Forged / Unsynced
  PWA -> IDB : Persist rejected log (PENDING_SYNC)
  PWA --> Staff : Red INVALID + exact code + alert tone
end

== Phase 3: Reconnection, Idempotent Sync & Conflict Reconciliation ==
note over PWA, API : 6. Browser 'online' event fires (or Staff clicks Sync Now)
PWA -> IDB : Load all PENDING_SYNC records
PWA -> API : 7. POST /operator/offline-sync/upload (batch with log_uuid)
API -> PG : 8. Deduplicate by log_uuid; lock electronic_tickets FOR UPDATE
alt Central Ticket ACTIVE
  API -> PG : Ticket ACTIVE -> USED; insert ticket_verification_logs; mark SYNCED
else Central Ticket Already USED (Another Device)
  API -> PG : Preserve central USED; insert sync_conflict_records (DUPLICATE_CONFLICT)
else Central Ticket CANCELLED (Post-Sync Cancel)
  API -> PG : Preserve central CANCELLED; insert sync_conflict_records (CANCELLED_CONFLICT)
end
API --> PWA : Per-record sync acknowledgements
PWA -> IDB : Mark records SYNCED; reset badge; auto-purge manifest 24h post-departure

opt Conflicts Detected
  API --> Mgr : Alert unresolved conflicts on Operator Dashboard
  Mgr -> API : 9. Review metadata & POST /operator/conflicts/{id}/resolve (note required)
  API -> PG : Mark SyncConflictRecord RESOLVED + append AuditLog
end
@enduml
```

### Nine-Step Disconnected Operational Lifecycle
1. **Online Authentication:** Staff authenticates over HTTPS on a standard non-incognito browser (`ASM-06`), receiving tenant-scoped JWT tokens.
2. **Authorized Manifest Download:** Ideally immediately after the $1$-hour booking cutoff (`OD-003`), staff requests `/offline-package` for an assigned trip (`FR-078`). Backend validates active staff status (`FR-018`) and `StaffTripAssignment` (`BR-056`).
3. **Local PWA Persistence:** Service Worker caches static application assets and the QR scanner bundle (`NFR-030`); IndexedDB stores the minimized JSON manifest, `manifest_checksum`, Ed25519 public key, and `purge_after_utc`.
4. **Offline QR Verification ($\le 300\text{ms}$, `NFR-009`):** Without network calls, the local verification module validates the Ed25519 signature via WebCrypto/TweetNaCl, checks `trip_id`/`operator_id` binding, verifies the ticket exists in the downloaded manifest with `ACTIVE` status (`BR-059`), and checks local IndexedDB history to reject same-device duplicates as `ALREADY_SCANNED_LOCALLY` (`BR-062`).
5. **Durable Local Logging:** Every valid and rejected offline scan is written to IndexedDB with a client-generated UUIDv4 `log_uuid`, `device_id`, `staff_user_id`, UTC timestamp, `local_outcome`, and `sync_status = PENDING_SYNC` (`FR-076`). A persistent unsynced badge guards logout/cache clearing (`FR-077`).
6. **Connectivity Restoration:** The browser `online` event (or manual **Sync Now** button) triggers background synchronization (`FR-079`). If the access token expired while offline, the PWA prompts re-authentication without clearing IndexedDB records.
7. **Idempotent Batch Upload:** The PWA posts `PENDING_SYNC` records in batches. Because `offline_verification_records.log_uuid` is a primary key, replaying batches up to $10\times$ (`NFR-012`) produces zero duplicate state mutations.
8. **Central Non-Destructive Reconciliation:** Inside row-locked PostgreSQL transactions, clean `ACTIVE` tickets transition to `USED`. If the central ticket is already `USED` or `CANCELLED`, central state is **never silently overwritten** (`NFR-031`); a `SyncConflictRecord` (`DUPLICATE_CONFLICT` or `CANCELLED_CONFLICT`) is created instead (`FR-081`).
9. **Operator Manager Conflict Review:** Under `OD-008` (**First-Timestamp-Wins + Mandatory Operator Manager Review**), the Operator Manager inspects conflicting devices, staff IDs, and UTC timestamps and closes the conflict with a mandatory resolution note logged to `audit_logs` (`FR-082`).

### Explicit Offline Limitations & Security Implications
* **Cross-Device Offline Duplicate Boundary (`BR-063`):** Two simultaneously disconnected staff devices cannot coordinate in real time. Same-device duplicates are blocked instantly; cross-device duplicates are detected post-hoc upon sync and surfaced as `DUPLICATE_CONFLICT`.
* **Late-Booking Visibility Window:** Downloading a manifest *before* the $1$-hour booking cutoff closes causes bookings completed right before cutoff to appear as `UNSYNCHRONIZED_TICKET` offline until refreshed.
* **Clock Skew Sensitivity (`ASM-06`):** First-Timestamp-Wins relies on staff device clocks staying within $\pm 5$ minutes of UTC; severe clock tampering is auditable via comparison against `synced_at_utc` and server-side `scanned_at_utc` of online scans.
* **Browser Storage & Privacy Safeguards (`NFR-033`):** Private/incognito modes are detected and blocked from offline preparation. IndexedDB never stores private signing keys, passenger emails, full phone numbers, or payment details, and automatically purges manifests $24$ hours post-departure once zero `PENDING_SYNC` records remain.

---

## 7. Payment Architecture (Chapa Sandbox Integration)

Payment processing strictly decouples `PaymentTransaction` from `Booking` (`BR-039`), prohibits client-side booking confirmation (`BR-042`), and guarantees safe handling of duplicate webhooks and late payments arriving after the $10$-minute seat-hold window (`FR-061`, `BR-048`).

```plantuml
@startuml BTE_Payment_Architecture
skinparam shadowing false
skinparam ArrowColor #334155
skinparam ParticipantBackgroundColor #F8FAFC
skinparam ParticipantBorderColor #334155

title BusTicket Ethiopia — Chapa Payment, Verification & Reconciliation Architecture

actor "Passenger" as Pax
participant "Flutter App" as App
participant "PaymentsModule\n(NestJS)" as PayMod
participant "TicketsModule\n(Ed25519)" as TktMod
database "PostgreSQL" as PG
participant "Chapa Sandbox" as Chapa
participant "NotificationsModule\n(Outbox)" as Notif

Pax -> App : Tap Pay Now (Booking in PENDING_PAYMENT)
App -> PayMod : POST /payments/initiate {bookingId}
PayMod -> PG : Verify ownership, PENDING_PAYMENT, & unexpired SeatHold
PayMod -> PG : INSERT payment_transactions (PENDING, unique merchant_tx_ref)
PayMod -> Chapa : POST /v1/transaction/initialize (tx_ref, amount, ETB, webhook_url)
Chapa --> PayMod : {checkout_url}
PayMod --> App : {checkout_url, tx_ref}
App -> Chapa : Open hosted checkout UI (Zero card/PIN data stored in app)
Pax -> Chapa : Authorize payment in Chapa UI
Chapa --> App : Redirect back (App displays "Verifying Payment..." only)

== Asynchronous Backend Verification (Authoritative Source of Truth) ==
Chapa -> PayMod : POST /webhooks/chapa (Payload + HMAC-SHA256 Signature)
PayMod -> PayMod : Verify HMAC signature against CHAPA_WEBHOOK_SECRET
alt Invalid Signature
  PayMod -> PG : Append security event to audit_logs
  PayMod --> Chapa : HTTP 401/403 (Zero state change)
else Valid Signature
  PayMod -> PG : SELECT payment_transactions WHERE merchant_tx_ref = $ref FOR UPDATE
  alt Already Finalized (SUCCESSFUL / RECONCILIATION_REQUIRED / REFUNDED)
    PayMod --> Chapa : HTTP 200 OK (Idempotent no-op)
  else Status == PENDING
    PayMod -> Chapa : GET /v1/transaction/verify/{tx_ref} (Server-to-Server Inquiry)
    Chapa --> PayMod : Authoritative {status, amount, currency, gateway_tx_id}
    PayMod -> PayMod : Assert amount == booking.total_amount_etb AND currency == 'ETB'

    alt Verified Failed / Cancelled
      PayMod -> PG : UPDATE payment_transactions SET status = FAILED
      PayMod -> Notif : Enqueue bilingual payment-failed alert (Hold remains retryable)
    else Verified Success & Amount Valid
      PayMod -> PG : BEGIN ACID TX: Lock booking, seat_hold, & trip_seat_inventory FOR UPDATE
      alt Seats Still Held for This Booking (or Unallocated)
        PayMod -> PG : Payment -> SUCCESSFUL; Booking -> CONFIRMED; Seats -> BOOKED
        PayMod -> TktMod : Generate 1..5 individual ACTIVE tickets + Ed25519 QR signatures
        TktMod -> PG : INSERT electronic_tickets (Same ACID TX)
        PayMod -> PG : COMMIT
        PayMod -> Notif : Enqueue async bilingual confirmation (FCM + Email)
      else Hold Expired & >= 1 Seat Re-Booked by Another Passenger
        PayMod -> PG : Payment -> RECONCILIATION_REQUIRED; Booking stays EXPIRED
        PayMod -> PG : INSERT refund_transactions (100%, PENDING) + audit_logs alert
        PayMod -> PG : COMMIT (New seat owner's reservation is untouched)
        PayMod -> Notif : Notify Passenger & System Administrator
      end
    end
    PayMod --> Chapa : HTTP 200 OK
  end
end
@enduml
```

### Core Payment Reliability Mechanisms
* **Idempotency & Replay Immunity (`FR-059`, `BR-045`, `NFR-012`):** Every initiation generates a globally unique `merchant_tx_ref`. Incoming webhooks acquire a row lock (`SELECT ... FOR UPDATE`) on `payment_transactions` by `merchant_tx_ref`; any already-settled transaction immediately short-circuits with HTTP `200 OK`. Partial unique index `uq_single_settled_payment_per_booking` prevents two retries for the same booking from ever both settling.
* **Atomic Confirmation + Ticket Issuance (`FR-060`, `FR-062`):** Booking confirmation, seat status transition (`HELD` $\rightarrow$ `BOOKED`), and issuance of all $1$–$5$ Ed25519-signed `ElectronicTicket` records execute inside a single PostgreSQL transaction—guaranteeing zero confirmed bookings without tickets and zero duplicate tickets (`UNIQUE (booking_passenger_id)`).
* **Late-Payment Reconciliation (`FR-061`, `BR-033`, `BR-048`):** If Chapa settles a payment after the $10$-minute hold expired and another passenger already locked/booked one of those seats, the backend never displaces the new owner. Instead, it marks the payment `RECONCILIATION_REQUIRED`, leaves the booking `EXPIRED`, queues a $100\%$ `PENDING` `RefundTransaction`, and alerts both the Passenger and System Administrator.
* **Tiered Refund Execution (`FR-085`, `FR-086`, `OD-005`):** Supports automated Chapa refund API execution where available in Sandbox, with a built-in auditable manual administrative settlement queue (`POST /admin/refunds/:id/complete`) enforced by database trigger `trg_enforce_refund_ceiling` (`BR-049`).

---

## 8. Technology and Architecture Decision Records (ADRs)

### ADR-01: Backend Architecture Style — Modular Monolith vs. Microservices
* **Decision:** Adopt a **Modular Monolith** built with NestJS (TypeScript) backed by a single PostgreSQL database.
* **Alternatives Considered:** (1) Microservices architecture (separate Booking, Payment, Ticketing, Auth, and Sync services with per-service databases); (2) Unstructured MVC monolith.
* **Selected Approach:** Strictly modular NestJS monolith with 18 isolated domain modules, unidirectional service dependencies, and a stateless HTTP tier.
* **Reasoning:** BusTicket Ethiopia's highest-risk invariant—atomic seat locking, booking confirmation, and $1$–$5$ individual ticket generation (`NFR-027`, `FR-060`, `FR-062`)—benefits massively from single-database ACID transactions rather than complex distributed Sagas/2PC. Furthermore, the **4-week capstone delivery window** (`BTE-ODAR-1.1`) makes microservice infrastructure overhead (service mesh, distributed tracing, cross-service schema drift) an unwarranted delivery risk.
* **Advantages:** Native ACID transactions across booking/payment/ticketing; single deployment artifact; zero network hop latency between domain modules; clear module seams allow future extraction (e.g., splitting `NotificationsModule` or `ReportsModule`) if traffic later scales beyond pilot volume.
* **Disadvantages:** All modules scale together vertically/horizontally as one stateless unit; developers must enforce module boundaries via ESLint/NestJS exports to prevent tight coupling.
* **Relevant Requirements:** `CD-03`, `NFR-019`, `NFR-022`, `NFR-023`, `NFR-027`.

### ADR-02: Flutter Passenger App State Management — BLoC vs. GetX
* **Decision:** Use **BLoC / Cubit (`flutter_bloc`)** with `equatable` and `get_it` (dependency injection) + `go_router`.
* **Alternatives Considered:** (1) **GetX** (reactive state + routing + DI all-in-one); (2) Riverpod; (3) Provider.
* **Selected Approach:** `flutter_bloc` (using `Bloc` for event-driven multi-step flows like booking/hold countdown/payment polling and `Cubit` for simpler screens like profile/language switching).
* **Reasoning:** The passenger app contains safety-critical, time-sensitive finite state machines: live $10$-minute hold timers with TalkBack announcements at $2\text{m}$/$30\text{s}$ (`FR-105`), multi-passenger forms, hosted payment handoff/polling, and online/offline ticket caching (`FR-065`). BLoC enforces unidirectional Event $\rightarrow$ State transitions that map directly to the project's UML State Machines and integrate cleanly with `bloc_test`. GetX's implicit global service locators and tight coupling of routing/UI/state reduce testability and introduce subtle lifecycle leaks under Android TalkBack and background/resume events.
* **Advantages:** Deterministic, auditable state transitions; first-class unit/widget testability (`NFR-021`); clean separation of UI from business logic; strong community and enterprise standard for Flutter.
* **Disadvantages:** Slightly higher initial boilerplate than GetX for simple CRUD screens (mitigated by using `Cubit` where full event streams are unnecessary).
* **Relevant Requirements:** `CD-01`, `FR-046`, `FR-065`, `FR-103`–`FR-106`, `NFR-021`, `NFR-034`.

### ADR-03: Passenger Mobile Local Storage — SQLite (`drift` / `sqflite`)
* **Decision:** Use **SQLite** (via `sqflite` or type-safe `drift`) for structured offline ticket caching alongside `flutter_secure_storage` for JWT tokens.
* **Alternatives Considered:** (1) `shared_preferences` (flat key-value); (2) Hive / Isar NoSQL local stores.
* **Selected Approach:** SQLite for cached confirmed bookings, individual electronic tickets, signed QR payloads, and standardized bilingual locations; `flutter_secure_storage` (Android Keystore-backed) exclusively for access/refresh tokens.
* **Reasoning:** Approved baseline specifies SQLite; relational tables cleanly mirror `bookings` $\rightarrow$ `electronic_tickets` ($1:1..5$), support fast offline querying by status or trip date, and survive app restarts reliably on Android 8.0+ (API 26) (`OD-007`). Separating tokens into Keystore-backed secure storage prevents unencrypted token leakage.
* **Advantages:** Zero-network e-ticket viewing at bus terminals (`FR-065`); structured relational queries; mature Android API 26 compatibility.
* **Disadvantages:** Requires simple local schema versioning when mobile ticket cache columns evolve.
* **Relevant Requirements:** `FR-064`, `FR-065`, `OD-007`, `NFR-024`.

### ADR-04: Web Dashboards Stack — React + TypeScript + Vite PWA
* **Decision:** Build the Operator Web Dashboard (PWA) and Administrator Web Dashboard (SPA) inside `apps/web/` using **React 18+ + TypeScript + Vite**, with **Workbox** (Service Worker), **Dexie.js** (typed IndexedDB wrapper), and **`html5-qrcode` / `@zxing/browser`** (WebRTC camera decoding).
* **Alternatives Considered:** (1) Flutter Web; (2) Angular; (3) Next.js SSR.
* **Selected Approach:** A Vite-built React TypeScript web application (`apps/web/`) hosting route-partitioned Operator PWA (`/operator/*`) and Administrator (`/admin/*`) portals with shared WCAG 2.1 AA components.
* **Reasoning:** Flutter Web renders primarily via CanvasKit, which degrades native HTML semantic landmarks, keyboard tabbing, and screen-reader WCAG 2.1 AA accessibility (`NFR-035`) and produces large offline PWA bundles. React + TypeScript shares the exact TypeScript language and OpenAPI-generated DTO contracts with the NestJS backend, offers rock-solid WebRTC camera integration (`NFR-026`), and pairs cleanly with Workbox + Dexie.js for durable offline IndexedDB verification (`NFR-030`).
* **Advantages:** Native semantic HTML/ARIA for WCAG 2.1 AA (`NFR-035`); tiny PWA payload for fast caching over Ethiopian mobile networks; shared TypeScript contracts with NestJS; mature CSV/PDF export libraries.
* **Disadvantages:** Team maintains both Dart (mobile) and TypeScript (backend + web), rather than a single language across all three clients.
* **Relevant Requirements:** `CD-02`, `CD-08`, `FR-070`, `FR-074`–`FR-082`, `NFR-025`, `NFR-026`, `NFR-030`, `NFR-035`.

### ADR-05: Asynchronous Notifications & Scheduled Jobs — PostgreSQL Transactional Outbox vs. Redis/RabbitMQ
* **Decision:** Use a **PostgreSQL-backed Transactional Outbox (`notification_records`)** polled by an in-process NestJS worker plus `@nestjs/schedule` cron jobs for hold/ticket expirations.
* **Alternatives Considered:** (1) BullMQ + Redis; (2) RabbitMQ / Apache Kafka.
* **Selected Approach:** Domain transactions write `QUEUED` rows into `notification_records` inside the same database commit; a decoupled background worker polls `QUEUED` rows using `SELECT ... FOR UPDATE SKIP LOCKED`, dispatches via FCM/SMTP, and performs up to $3$ exponential-backoff retries (`FR-090`).
* **Reasoning:** Eliminates an extra stateful broker (Redis/RabbitMQ) from the 4-week deployment footprint while guaranteeing zero lost notifications on crashes and zero rollback of confirmed bookings when FCM or SMTP experiences outages (`FR-089`, `BR-069`, `NFR-011`). Using `SKIP LOCKED` keeps the worker completely safe across multiple stateless NestJS instances (`NFR-023`).
* **Advantages:** Zero extra infrastructure to host/monitor; exact transactional consistency between booking commit and notification queuing; multi-instance safe.
* **Disadvantages:** Slightly higher polling overhead than push-based brokers at massive throughput (tens of thousands of messages/sec)—easily replaceable with BullMQ later without changing domain modules.
* **Relevant Requirements:** `FR-047`, `FR-087`–`FR-090`, `BR-058`, `BR-069`, `NFR-010`, `NFR-011`, `NFR-023`.

### ADR-06: Data Access & Migrations — `pg` (`node-postgres`) + Kysely + Ordered Raw SQL Migrations
* **Decision:** Use **`pg` (`node-postgres`)** paired with **Kysely** (SQL-first typed query builder) and **ordered raw `.sql` migrations** (`database/migrations/`), rather than an ORM with a parallel schema DSL.
* **Alternatives Considered:** (1) Prisma ORM + `$queryRaw`; (2) TypeORM; (3) Knex.js raw query builder.
* **Selected Approach:** A `DatabaseService` managing a `pg.Pool`, a Kysely instance (`PostgresDialect`) for `strict: true` compile-time query typing, and an explicit `withTransaction()` wrapper on a dedicated `pg.PoolClient` executing `BEGIN` → `SET TRANSACTION ISOLATION LEVEL READ COMMITTED` → deterministic `SELECT ... FOR UPDATE ORDER BY id ASC` / `SKIP LOCKED` → `COMMIT`/`ROLLBACK`. Authoritative PostgreSQL DDL (`docs/database/physical_postgresql_schema.sql`) and versioned `.sql` migrations own all triggers, `btree_gist` exclusion constraints, and partial unique indexes directly.
* **Reasoning:** The schema relies heavily on PostgreSQL-specific primitives (`EXCLUDE USING gist`, partial unique indexes, `DEFERRABLE` constraint triggers, `INET`, and trigger exceptions) that Prisma's schema DSL cannot natively model without shadow-DB drift. SQL-first Kysely + `pg` preserves exact TypeScript safety (`NFR-019`) and mathematical row-locking certainty (`NFR-027`) with a single source of truth.
* **Advantages:** Compile-time TypeScript query safety; zero dual-schema drift; native `.forUpdate()` / `.skipLocked()` and full access to PostgreSQL error codes (`23505`, `23P01`, `P0001`).
* **Disadvantages:** Table TypeScript interfaces in `apps/backend/src/database/` must stay synchronized with SQL migrations.
* **Relevant Requirements:** `CD-03`, `NFR-019`, `NFR-027`, `NFR-028`.

### ADR-07: Repository Strategy — Pragmatic Monorepo vs. Separate Repositories
* **Decision:** Use a **Pragmatic Monorepo** managing the NestJS backend, React web dashboards, Flutter mobile app, database migrations, and project documentation in one Git repository.
* **Alternatives Considered:** Separate repositories (4–5 polyrepos: `bte-api`, `bte-mobile`, `bte-web-operator`, `bte-web-admin`, `bte-docs`).
* **Selected Approach:** Single Git monorepo using `npm` per app (`apps/backend`, `apps/web`) alongside `apps/mobile` (Flutter/Dart) and `docs/`.
* **Reasoning:** In a tight **4-week vertical-slice capstone sprint** (`BTE-ODAR-1.1`), API contract changes (DTOs, enums, error codes like `ALREADY_SCANNED_LOCALLY` or `RECONCILIATION_REQUIRED`) span backend, web PWA, and mobile clients simultaneously. A monorepo enables atomic cross-stack pull requests, single-source-of-truth OpenAPI contract generation, and unified CI verification (`tsc`, ESLint, Jest, Flutter test) without version-publishing friction.
* **Advantages:** Atomic schema + API + UI PRs; zero npm registry publishing overhead for shared types/UI; unified documentation and grading artifact for academic supervisors.
* **Disadvantages:** CI pipelines must use path filters so Flutter builds do not re-run on web-only changes and vice versa.
* **Relevant Requirements:** `NFR-019`, `NFR-020`, `NFR-021`, `BTE-ODAR-1.1` (4-Week Sprint Constraint).

---

## 9. Repository Structure

```text
BusTicket/
├── .github/
│   └── workflows/                     # Path-filtered CI (backend-ci.yml, web-ci.yml, flutter-ci.yml)
├── apps/
│   ├── backend/                       # NestJS Modular Monolith (Node.js / TypeScript, npm)
│   │   ├── src/
│   │   │   ├── common/                # Guards (JWT, RBAC, Tenant), Interceptors, Filters, Crypto (Ed25519)
│   │   │   ├── config/                # Env validation schemas
│   │   │   ├── database/              # pg Pool, Kysely types, DatabaseService & TransactionManager
│   │   │   ├── health/                # GET /api/v1/health database readiness probe
│   │   │   └── modules/               # 18 Domain Modules (auth, users, operators, staff, locations,
│   │   │                              # buses, routes, trips, seat-inventory, bookings, payments,
│   │   │                              # tickets, verification, offline-sync, notifications,
│   │   │                              # reports, admin, audit)
│   │   └── test/                      # Jest unit, PostgreSQL concurrency integration, and e2e tests
│   ├── web/                           # Operator PWA & Administrator Web Dashboard (React + TypeScript + Vite, npm)
│   │   ├── src/
│   │   │   ├── features/              # operator (fleet, routes, trips, staff, scanner, conflicts, reports)
│   │   │   │                          # & admin (kpis, operators, passengers, locations, policies, audits)
│   │   │   ├── offline/               # Dexie.js IndexedDB schema, Ed25519 local verifier, sync engine
│   │   │   └── sw/                    # Workbox Service Worker caching strategy
│   │   └── tests/                     # Vitest + Playwright offline & accessibility (axe-core) tests
│   └── mobile/                        # Passenger Mobile App (Flutter / Dart / Material 3 / Android API 26+)
│       ├── lib/
│       │   ├── core/                  # Dio HTTP + JWT interceptor, SQLite DB, SecureStorage, L10n (en/am)
│       │   └── features/              # auth, search, seat_selection (2D + TalkBack list), booking,
│       │                              # payment_chapa, tickets_offline, notifications, profile
│       ├── assets/fonts/              # Embedded Noto Sans Ethiopic font (NFR-018)
│       └── test/                      # bloc_test unit tests, widget tests, TalkBack semantics tests
├── database/
│   ├── migrations/                    # Ordered versioned raw .sql migrations (tables, GiST constraints, triggers)
│   ├── seeds/                         # Standardized Ethiopian bilingual locations & pilot test fixtures
│   └── scripts/                       # Automated pg_dump backup & restore verification scripts (NFR-013)
├── docs/
│   ├── api/                           # BTE-API-1.0 & OpenAPI 3.0.3 YAML (openapi_v1.yaml)
│   ├── architecture/                  # System Context, High-Level, Component, Deployment & ADRs
│   ├── database/                      # Database Design Specification & Physical PostgreSQL DDL
│   ├── design/                        # Use Case, Activity, Class, State Machine & UI/UX specs
│   ├── diagrams/                      # Editable PlantUML sources & PDF exports
│   └── requirements/                  # BTE-SRS-1.1, BTE-BRS-1.1, BTE-RTM-1.1, BTE-ODAR-1.1
├── docker-compose.yml                 # Local dev orchestration (PostgreSQL 15+, MailHog SMTP)
├── .env.example
├── .gitignore
├── AGENTS.md
├── PROGRESS.md
└── README.md
```

---

## 10. Architecture-to-Requirements Traceability

| Architecture Element / ADR | Functional Requirements (SRS) | Business Rules (BRS) | NFRs & Locked Decisions |
|---|---|---|---|
| **NestJS Modular Monolith & 18 Modules (`ADR-01`)** | `FR-001`–`FR-102` | `BR-001`–`BR-073` | `CD-03`, `NFR-007`, `NFR-019`, `NFR-020`, `NFR-022`, `NFR-023` |
| **Security Architecture (JWT, RBAC, Tenant Guard, Ed25519, Audit)** | `FR-001`–`FR-018`, `FR-066`, `FR-099`–`FR-102` | `BR-001`–`BR-008`, `BR-051`, `BR-070`, `BR-073` | `CD-04`, `NFR-001`–`NFR-006`, `NFR-032` |
| **Flutter Android App + BLoC + SQLite + L10n (`ADR-02`, `ADR-03`)** | `FR-007`, `FR-036`–`FR-055`, `FR-064`–`FR-067`, `FR-103`–`FR-107` | `BR-026`–`BR-040`, `BR-050`, `BR-074` | `CD-01`, `ASM-01`, `ASM-02`, `ASM-07`, `OD-007`, `NFR-016`–`NFR-018`, `NFR-024`, `NFR-034`, `NFR-036`, `NFR-037` |
| **Operator PWA Offline-First Architecture (`ADR-04`)** | `FR-068`–`FR-082`, `FR-105` | `BR-053`–`BR-065` | `CD-02`, `CD-08`, `ASM-06`, `OD-008`, `NFR-004`, `NFR-009`, `NFR-012`, `NFR-015`, `NFR-025`, `NFR-026`, `NFR-030`, `NFR-031`, `NFR-033`, `NFR-035` |
| **Payment & Reconciliation Architecture (Chapa Sandbox)** | `FR-053`–`FR-063`, `FR-083`–`FR-086`, `FR-094`, `FR-096` | `BR-033`, `BR-039`, `BR-041`–`BR-052`, `BR-066`, `BR-067`, `BR-071` | `CD-05`, `CD-06`, `ASM-05`, `OD-004`–`OD-006`, `OD-009`, `NFR-006`, `NFR-012`, `NFR-028`, `NFR-029` |
| **PostgreSQL ACID Persistence & Transactional Outbox (`ADR-05`, `ADR-06`)** | `FR-044`–`FR-051`, `FR-087`–`FR-090` | `BR-017`, `BR-026`–`BR-032`, `BR-058`, `BR-068`, `BR-069` | `CD-03`, `OD-001`–`OD-003`, `OD-010`, `NFR-008`, `NFR-010`, `NFR-011`, `NFR-013`, `NFR-027` |
| **Pragmatic Monorepo & Deployment Topology (`ADR-07`)** | `FR-091`–`FR-098` | `BR-072` | `NFR-013`, `NFR-014`, `NFR-019`–`NFR-023` |