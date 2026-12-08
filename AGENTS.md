# BusTicket Ethiopia — Agent Engineering Constitution

## 1. Project Identity & Locked Stack
BusTicket Ethiopia is a centralized, multi-operator intercity bus ticketing and management system. Do not alter any confirmed architectural decision:
- **Backend (`apps/backend/`):** Node.js, NestJS, TypeScript (`strict: true`), REST API (`/api/v1`), OpenAPI 3.0.3.
- **Database:** PostgreSQL 15+ (ACID transactions, pessimistic row locking).
- **Web Portals (`apps/web/`):** Operator Web Dashboard (including PWA + IndexedDB + WebRTC camera QR scanner) and Administrator Web Dashboard.
- **Mobile App (`apps/mobile/`):** Flutter / Dart, **Android only** (`minSdk 26` / Android 8.0+), bilingual **English (`en`) & Amharic (`am`)**, Android TalkBack accessible.
- **External Integrations:** Chapa Payment Gateway (Sandbox), Firebase Cloud Messaging (FCM), Transactional Email (SMTP/Sandbox).

## 2. Authoritative Design Baseline (`docs/`)
Never invent endpoints, tables, statuses, or features unsupported by these baseline documents:
- Requirements & Policies: `docs/requirements/software_requirements_specification.md`, `docs/requirements/business_rules_specification.md`, `docs/requirements/outstanding_decisions_and_assumptions_register.md`
- Architecture & DB: `docs/architecture/software_architecture_design_specification.md`, `docs/database/database_design_specification.md`, `docs/database/physical_postgresql_schema.sql`
- API Contract: `docs/api/openapi_v1.yaml`, `docs/api/rest_api_design_specification.md`
- UML Specs: `docs/design/use_case_model_specification.md`, `docs/design/uml_sequence_diagram_design_specification.md`, `docs/design/uml_state_machine_diagrams_specification.md`
- Session Tracker: `PROGRESS.md` (read at the start of every session; update at the end of every completed slice).

## 3. Mandatory Workflow: Read → Challenge → Approve → Build
1. **Scoped Reading Only:** Read `PROGRESS.md` and ONLY the specific sections of `docs/` relevant to the current slice. Do not bulk-load unrelated docs.
2. **Challenge First:** Before creating or editing code for a slice, audit the relevant SQL schema, OpenAPI contract, and Business Rules for mismatches, race conditions, or missing edge cases, and present a concise file-by-file plan.
3. **Wait for Approval:** Stop and wait for explicit user approval before writing code.
4. **Keep Docs Honest:** If a genuine inconsistency is discovered and approved for change, update the affected file in `docs/` in the same commit as the code.
5. **Verify Before Done:** Do not mark any slice complete until typecheck, lint, and automated tests pass.

## 4. Non-Negotiable Domain Invariants
- **Multi-Operator Tenant Isolation (`BR-005`):** For `OPERATOR_MANAGER` and `OPERATOR_STAFF`, derive `operator_id` strictly from the verified JWT payload. Never trust a client-supplied `operator_id`.
- **Direct Routes Only (`BR-013`):** Origin ≠ Destination; zero intermediate stops in v1.0.
- **Concurrency-Safe Seat Locking (`BR-026`, `NFR-027`):** Enforce 1–5 seats per booking, 10-minute holds, and 1-hour booking cutoff inside ACID PostgreSQL transactions (`SELECT ... FOR UPDATE`, ordered seat labels, all-or-nothing rollback).
- **Decoupled State Machines (`BR-039`, `NFR-029`):** Keep `BookingStatus`, `PaymentStatus`, `TicketStatus`, and `OfflineSyncStatus` strictly separate.
- **Backend-Verified Idempotent Payments (`BR-042`–`BR-048`):** Verify Chapa HMAC signature + server-to-server `/verify` inquiry (status, amount, `ETB`, `tx_ref`). Never confirm from client redirects. If payment succeeds after hold expiry and seats were taken, set `RECONCILIATION_REQUIRED` and queue a 100% refund without displacing the new seat owner.
- **Individual Signed QR E-Tickets (`BR-050`, `NFR-004`):** Generate 1 e-ticket and 1 Ed25519-signed QR per traveler-seat pair. Private signing key stays strictly on the backend; browsers receive only the public key.
- **Honest Offline Verification (`BR-063`, `NFR-031`):** Offline scanning protects against same-device duplicates only. Never claim global real-time duplicate prevention offline; flag `DUPLICATE_CONFLICT` and `CANCELLED_CONFLICT` on sync without silent overwrites.
- **Full-Booking Cancellation & Tiered Refunds (`OD-004`, `OD-005`, `OD-009`):** No partial cancellations. Passenger cancel allowed `>= 24h` before departure (100% if `>= 48h`, 80% if `24–48h`; 100% on operator trip cancellation).
- **Immutable History (`BR-040`, `FR-102`):** Never hard-delete bookings, payments, refunds, tickets, or `audit_logs`. Expose zero edit/delete endpoints for `audit_logs`.
- **Decoupled Notifications (`BR-069`):** Notification provider failures must never roll back core booking, payment, or cancellation transactions.

## 5. Verification Commands (Update Once Scaffolded in Slice 0)
- Backend: `cd apps/backend && npm run typecheck && npm run lint && npm test`
- Web: `cd apps/web && npm run typecheck && npm run lint && npm run build`
- Mobile: `cd apps/mobile && flutter analyze && flutter test`