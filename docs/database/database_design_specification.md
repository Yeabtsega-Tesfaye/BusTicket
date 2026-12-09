# BusTicket Ethiopia — Database Design and Entity Relationship Model

**Document ID:** BTE-DBM-1.0  
**Target RDBMS:** PostgreSQL 15+ (ACID Relational Model)  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`), and BTE-CD-1.0.  
**Linked Deliverables:**
* `bte_conceptual_erd.puml` — Conceptual Entity Relationship Diagram (Crow's Foot)
* `bte_logical_erd.puml` — Logical Entity Relationship Diagram (Crow's Foot)
* `bte_postgresql_schema.sql` — Executable Physical PostgreSQL 15+ DDL Script

---

## 1. Entity Identification and Normalization Rationale

Analyzing the 27 candidate concepts against 3NF/BCNF normalization principles and v1.0 scope constraints yields **26 physical tables** and **20 PostgreSQL enumerated types**, eliminating redundant join hierarchies and sparse tables while preserving strict domain boundaries:

| Candidate Concept(s) | Normalized Physical Table(s) | Architectural Rationale |
|---|---|---|
| Users & Auth, Operator Staff | `users`, `refresh_tokens`, `verification_tokens`, `staff_trip_assignments` | Single-table inheritance on `users` with a `role` enum and checked `operator_id` binding avoids multi-table auth joins while enforcing tenant ownership (`BR-005`, `BR-007`). Separate `refresh_tokens` and `verification_tokens` support stateless JWT rotation, logout revocation, and time-limited OTP/password resets (`FR-001`–`FR-004`, `FR-018`). |
| Roles & Permissions | `user_role` ENUM *(no table)* | v1.0 defines exactly four fixed roles (`PASSENGER`, `OPERATOR_MANAGER`, `OPERATOR_STAFF`, `SYSTEM_ADMIN`) (`BR-003`). Modeling roles as a strongly typed PostgreSQL ENUM avoids unnecessary dynamic RBAC tables. |
| Passengers | `passenger_profiles` | 1-to-1 extension of `users` isolating passenger-only mobile fields (`fcm_device_token`, push/email opt-ins) so operator/admin rows carry zero sparse columns. |
| Operators | `operators` | Independent multi-tenant boundary governing onboarding approval, suspension, and logical isolation (`BR-004`, `BR-005`, `BR-008`). |
| Buses, Seat Layouts, Seats | `buses`, `bus_seat_templates` | Each bus has exactly one active seating grid in v1.0 (`BR-011`). Merging `SeatLayout` and `Seat` into `bus_seat_templates` (grid cell coordinates + seat label) eliminates an unnecessary 1:1 layout header table. |
| Locations, Routes, Trips, Trip Seat Inventory | `locations`, `direct_routes`, `trips`, `trip_seat_inventory` | `locations` stores centrally standardized bilingual (`name_en`, `name_am`) cities/terminals (`BR-009`). `direct_routes` enforces origin-to-destination only with zero intermediate stops (`BR-013`). `trip_seat_inventory` materializes bookable seats per trip for row-level concurrency locking (`BR-026`). |
| Bookings, Seat Holds, Travelers, Traveler-Seat Assignments | `seat_holds`, `bookings`, `booking_passengers` | Companions in a multi-passenger booking are not independent platform accounts; combining traveler details and seat assignment into `booking_passengers` preserves immutable per-booking traveler snapshots in 3NF (`BR-036`, `BR-037`). |
| Payments, Payment Attempts, Refunds | `payment_transactions`, `refund_transactions` | Each Chapa checkout attempt (including retries after `FAILED` per `FR-056`) is a row in `payment_transactions` keyed by unique `merchant_tx_ref`. Splitting `payments` and `payment_attempts` would duplicate gateway status tracking and complicate refund references (`BR-044`, `BR-049`). |
| Electronic Tickets, QR Verification, Offline Verification, Sync Packages, Conflicts | `electronic_tickets`, `offline_sync_packages`, `offline_verification_records`, `ticket_verification_logs`, `sync_conflict_records` | Separates central immutable boarding logs (`ticket_verification_logs`) from client-originated offline scan events (`offline_verification_records`), manifest download receipts (`offline_sync_packages`), and manager-reviewed conflict records (`sync_conflict_records`) (`BR-057`, `BR-059`–`BR-065`). |
| Notifications, Audit Logs, Platform Policies, Idempotency | `notification_records`, `idempotency_keys`, `audit_logs`, `platform_policy_configs` | Decoupled asynchronous notification log (`BR-069`), per-actor `Idempotency-Key` response cache (`NFR-012`), append-only immutable audit trail (`BR-073`), and versioned policy table storing locked v1.0 thresholds (`OD-001`–`OD-005`). |

---

## 2. Data Dictionary

### 2.1 Authentication, Users & Operators

| Table | Column | PostgreSQL Type | Keys / Refs | Nullable | Unique | Default | Check / Notes |
|---|---|---|---|---|---|---|---|
| `operators` | `id` | `UUID` | PK | NO | YES | `gen_random_uuid()` | Tenant identifier |
| `operators` | `legal_name` | `VARCHAR(150)` | — | NO | YES | — | Official bus company name |
| `operators` | `license_number` | `VARCHAR(80)` | — | NO | YES | — | Verified offline (`ASM-04`) |
| `operators` | `contact_email` / `contact_phone` / `headquarters_address` | `VARCHAR(255)` / `VARCHAR(20)` / `TEXT` | — | `headquarters_address` YES | NO | — | Company contact & HQ metadata |
| `operators` | `status` | `operator_status` | — | NO | NO | `'PENDING_APPROVAL'` | `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `SUSPENDED` |
| `operators` | `rejection_reason` | `TEXT` | — | YES | NO | — | Required non-empty when `status = 'REJECTED'` |
| `operators` | `approved_by_admin_id` | `UUID` | FK `users(id)` | YES | NO | — | Approving System Admin |
| `users` | `id` | `UUID` | PK, UQ `(id, operator_id)` | NO | YES | `gen_random_uuid()` | Global user identifier |
| `users` | `operator_id` | `UUID` | FK `operators(id)` | YES | NO | — | `NOT NULL` iff `OPERATOR_MANAGER`/`OPERATOR_STAFF` |
| `users` | `full_name` | `VARCHAR(120)` | — | NO | NO | — | UTF-8 English/Amharic |
| `users` | `email` / `phone_number` | `VARCHAR(255)` / `VARCHAR(20)` | — | YES | YES | — | `email IS NOT NULL OR phone_number IS NOT NULL` (`BR-001`) |
| `users` | `password_hash` | `TEXT` | — | NO | NO | — | Argon2id/bcrypt hash (`NFR-001`) |
| `users` | `role` / `status` | `user_role` / `user_status` | — | NO | NO | `'PENDING_VERIFICATION'` | Enforces `BR-003` (`PENDING_VERIFICATION`, `ACTIVE`, `SUSPENDED`, `INACTIVE`) |
| `users` | `preferred_language` | `language_code` | — | NO | NO | `'en'` | `'en'` or `'am'` (`FR-106`) |
| `passenger_profiles` | `user_id` | `UUID` | PK, FK `users(id)` | NO | YES | — | 1:1 passenger extension |
| `passenger_profiles` | `fcm_device_token` | `TEXT` | — | YES | NO | — | Android FCM push token |
| `passenger_profiles` | `email_verified`, `notify_via_push`, `notify_via_email` | `BOOLEAN` | — | NO | NO | `FALSE`/`TRUE`/`TRUE` | Channel toggles |
| `refresh_tokens` | `id`, `user_id`, `token_family_id`, `token_hash`, `expires_at_utc`, `revoked_at_utc` | `UUID`, `UUID`, `UUID`, `VARCHAR(255)`, `TIMESTAMPTZ` | PK `id`, FK `users(id)` | `revoked_at_utc` YES | `token_hash` | `gen_random_uuid()` | `expires_at_utc > created_at_utc`; partial active index `(user_id)` |
| `verification_tokens` | `id`, `user_id`, `purpose`, `code_hash`, `attempt_count`, `expires_at_utc`, `used_at_utc` | `UUID`, `UUID`, `token_purpose`, `VARCHAR(255)`, `SMALLINT`, `TIMESTAMPTZ` | PK `id`, FK `users(id)` | `used_at_utc` YES | NO | `gen_random_uuid()`, `0` | Single-use OTP/reset token; `attempt_count >= 0` (`FR-001`, `FR-004`) |

### 2.2 Transportation & Inventory

| Table | Column | PostgreSQL Type | Keys / Refs | Nullable | Unique | Default | Check / Notes |
|---|---|---|---|---|---|---|---|
| `locations` | `id`, `name_en`, `name_am`, `region`, `terminal_name_en`, `terminal_name_am`, `is_active` | `UUID`, `VARCHAR`, `BOOLEAN` | PK `id` | NO | `(name_en, terminal_name_en)` | `TRUE` | Standardized bilingual terminals (`FR-023`, `FR-107`) |
| `direct_routes` | `id`, `operator_id`, `origin_location_id`, `destination_location_id`, `estimated_duration_min`, `distance_km`, `is_active` | `UUID`, `INTEGER`, `NUMERIC(7,2)`, `BOOLEAN` | PK `id`, FK `operators`, `locations` (x2) | `distance_km` YES | Partial active `(operator_id, origin, dest)` | `TRUE` | `origin <> dest`; `duration > 0`; `distance > 0` (`BR-013`–`BR-015`) |
| `buses` | `id`, `operator_id`, `plate_number`, `model`, `bus_class`, `total_capacity`, `grid_rows`, `grid_columns`, `status` | `UUID`, `VARCHAR`, `INTEGER`, `SMALLINT`, `bus_status` | PK `id`, FK `operators(id)` | `grid_rows`, `grid_columns` YES | `plate_number`, `(id, operator_id)` | `'ACTIVE'` | `total_capacity BETWEEN 10 AND 80`; `grid_rows 1..25`, `grid_columns 3..6` (`BR-010`) |
| `bus_seat_templates` | `id`, `bus_id`, `seat_label`, `row_number`, `col_number`, `cell_type`, `position_type` | `UUID`, `VARCHAR(10)`, `SMALLINT`, `seat_cell_type`, `seat_position_type` | PK `id`, FK `buses(id)` | `seat_label`, `position_type` YES | `(bus_id, row, col)`, partial `(bus_id, seat_label)` | — | `seat_label` & `position_type` (`WINDOW`/`AISLE`/`MIDDLE`) required iff `cell_type = 'SEAT'` (`BR-011`) |
| `trips` | `id`, `operator_id`, `route_id`, `bus_id`, `departure_time_utc`, `estimated_arrival_time_utc`, `base_fare_etb`, `status`, `cancellation_reason` | `UUID`, `TIMESTAMPTZ`, `NUMERIC(10,2)`, `trip_status`, `TEXT` | PK `id`, composite FKs `(route_id, operator_id)` & `(bus_id, operator_id)` | `cancellation_reason` YES | `(id, operator_id)` | `'DRAFT'` | `arrival > departure`; `fare > 0`; GiST exclusion prevents bus overlap (`BR-017`–`BR-020`) |
| `staff_trip_assignments` | `id`, `trip_id`, `staff_user_id`, `operator_id`, `assigned_by_manager_id`, `is_active` | `UUID`, `BOOLEAN` | PK `id`, composite tenant FKs to `trips` & `users` | NO | Partial active `(trip_id, staff_user_id)` | `TRUE` | Enforces `BR-056` |
| `trip_seat_inventory` | `id`, `trip_id`, `seat_template_id`, `seat_label`, `status`, `seat_hold_id`, `hold_expires_at_utc`, `version` | `UUID`, `VARCHAR(10)`, `seat_status`, `TIMESTAMPTZ`, `INTEGER` | PK `id`, FK `trips`, `bus_seat_templates` (`ON DELETE SET NULL`), `seat_holds` | `seat_template_id`, `seat_hold_id`, `hold_expires_at_utc` YES | `(trip_id, seat_label)`, `(trip_id, seat_template_id)` | `'AVAILABLE'`, `version=1` | State-column consistency CHECK (`BR-026`); preserves historical seats on layout rebuild |

### 2.3 Booking, Payment, Ticketing & Governance

| Table | Column | PostgreSQL Type | Keys / Refs | Nullable | Unique | Default | Check / Notes |
|---|---|---|---|---|---|---|---|
| `seat_holds` | `id`, `passenger_id`, `trip_id`, `seat_count`, `seat_labels`, `status`, `expires_at_utc`, `released_at_utc` | `UUID`, `SMALLINT`, `TEXT[]`, `seat_hold_status`, `TIMESTAMPTZ` | PK `id`, FK `users`, `trips` | `released_at_utc` YES | NO | `'ACTIVE'`, `'{}'` | `seat_count BETWEEN 1 AND 5`; `status` in `ACTIVE`/`CONSUMED`/`EXPIRED`/`RELEASED` (`OD-001`, `OD-002`) |
| `bookings` | `id`, `booking_reference`, `passenger_id`, `trip_id`, `operator_id`, `seat_hold_id`, `seat_count`, `unit_fare_etb`, `total_amount_etb`, `status`, `cancellation_reason` | `UUID`, `VARCHAR(20)`, `SMALLINT`, `NUMERIC(10,2)`, `booking_status`, `TEXT` | PK `id`, FK `users`, `seat_holds`, composite FK `(trip_id, operator_id)` | `seat_hold_id`, `cancellation_reason` YES | `booking_reference`, `seat_hold_id` | `'PENDING_PAYMENT'` | `seat_count BETWEEN 1 AND 5`; `total = unit_fare * seat_count` (`BR-038`) |
| `booking_passengers` | `id`, `booking_id`, `trip_id`, `operator_id`, `trip_seat_id`, `seat_label`, `traveler_full_name`, `traveler_phone`, `id_reference`, `is_active_allocation` | `UUID`, `VARCHAR(64)`, `BOOLEAN` | PK `id`, composite FKs to `bookings` & `trip_seat_inventory` | `id_reference` YES | `(booking_id, trip_seat_id)`, partial active `(trip_id, trip_seat_id)` | `TRUE` | Deferred trigger verifies 1–5 rows matching `bookings.seat_count` (`BR-036`) |
| `payment_transactions` | `id`, `booking_id`, `trip_id`, `operator_id`, `merchant_tx_ref`, `gateway_tx_id`, `provider`, `amount_etb`, `currency`, `status`, `checkout_url`, `verified_at_utc` | `UUID`, `VARCHAR`, `NUMERIC(10,2)`, `CHAR(3)`, `payment_status`, `TEXT`, `TIMESTAMPTZ` | PK `id`, composite FK to `bookings` | `gateway_tx_id`, `checkout_url`, `verified_at_utc` YES | `merchant_tx_ref`, `gateway_tx_id`, partial settled `(booking_id)` | `'CHAPA'`, `'ETB'`, `'PENDING'` | `amount_etb > 0 AND currency = 'ETB'` (`BR-042`–`BR-046`) |
| `refund_transactions` | `id`, `payment_id`, `booking_id`, `operator_id`, `amount_etb`, `refund_percent`, `reason`, `status`, `gateway_refund_ref`, `admin_note`, `processed_by_admin_id` | `UUID`, `NUMERIC(10,2)`, `SMALLINT`, `TEXT`, `refund_status`, `VARCHAR(120)` | PK `id`, composite FK to `payment_transactions`, FK `users` | `gateway_refund_ref`, `admin_note`, `processed_by_admin_id` YES | `gateway_refund_ref` | `'PENDING'` | `amount > 0`; `refund_percent IN (80, 100)`; ceiling trigger (`BR-049`, `OD-005`) |
| `electronic_tickets` | `id`, `ticket_code`, `booking_id`, `booking_passenger_id`, `trip_id`, `operator_id`, `seat_label`, `traveler_name`, `qr_payload`, `qr_signature`, `status`, `used_at_utc` | `UUID`, `VARCHAR`, `TEXT`, `ticket_status`, `TIMESTAMPTZ` | PK `id`, composite FK to `booking_passengers` | `used_at_utc` YES | `ticket_code`, `booking_passenger_id` | `'ACTIVE'` | 1:1 per traveler-seat pair (`BR-050`, `BR-051`) |
| `offline_sync_packages` | `id`, `trip_id`, `operator_id`, `staff_user_id`, `ticket_count`, `manifest_checksum`, `generated_at_utc`, `purge_after_utc` | `UUID`, `INTEGER`, `VARCHAR(64)`, `TIMESTAMPTZ` | PK `id`, composite tenant FKs to `trips` & `users` | NO | NO | `NOW()` | `ticket_count >= 0`; tracks manifest download (`FR-078`, `NFR-033`) |
| `offline_verification_records` | `log_uuid`, `ticket_id`, `raw_ticket_code`, `trip_id`, `operator_id`, `staff_user_id`, `device_id`, `local_outcome`, `scanned_at_utc`, `sync_status`, `synced_at_utc` | `UUID`, `VARCHAR`, `TIMESTAMPTZ`, `offline_sync_status` | PK `log_uuid`, composite tenant FKs | `ticket_id` (`NULL` on `WRONG_OPERATOR`/`NOT_FOUND`), `synced_at_utc` YES | `log_uuid` | `'PENDING_SYNC'` | Idempotent client UUID key (`FR-076`, `NFR-012`) |
| `ticket_verification_logs` | `id`, `ticket_id`, `raw_ticket_code`, `trip_id`, `operator_id`, `verifier_user_id`, `mode`, `outcome`, `device_id`, `offline_log_uuid`, `scanned_at_utc`, `synced_at_utc` | `UUID`, `VARCHAR`, `verification_mode`, `TIMESTAMPTZ` | PK `id`, composite tenant FKs, FK `offline_verification_records` | `ticket_id` (`NULL` on `WRONG_OPERATOR`/`NOT_FOUND`), `device_id`, `offline_log_uuid`, `synced_at_utc` YES | `offline_log_uuid` | `NOW()` | Immutable boarding log (`BR-057`) |
| `sync_conflict_records` | `id`, `operator_id`, `ticket_id`, `offline_log_uuid`, `primary_verification_log_id`, `conflict_type`, `conflicting_device_id`, `conflicting_staff_id`, `conflicting_scanned_at_utc`, `is_resolved`, `resolution_outcome`, `resolution_note`, `resolved_by_manager_id` | `UUID`, `conflict_type`, `VARCHAR`, `TIMESTAMPTZ`, `BOOLEAN`, `TEXT` | PK `id`, composite tenant FKs, FK `offline_verification_records`, `ticket_verification_logs` | Resolution columns & primary log YES | `offline_log_uuid` | `FALSE` | Resolution completeness CHECK (`FR-081`, `FR-082`, `OD-008`) |
| `notification_records` | `id`, `user_id`, `booking_id`, `channel`, `language`, `event_type`, `title`, `body`, `delivery_status`, `retry_count`, `next_attempt_at_utc`, `last_error`, `read_at_utc`, `sent_at_utc` | `UUID`, `notification_channel`, `language_code`, `VARCHAR`, `TEXT`, `notification_status`, `SMALLINT`, `TIMESTAMPTZ` | PK `id`, FK `users`, `bookings` | `booking_id`, `last_error`, `read_at_utc`, `sent_at_utc` YES | NO | `'en'`, `'QUEUED'`, `0`, `NOW()` | `retry_count BETWEEN 0 AND 3` (`FR-087`–`FR-090`) |
| `idempotency_keys` | `id`, `actor_id`, `idempotency_key`, `request_method`, `request_path`, `request_hash`, `response_status`, `response_body`, `expires_at_utc` | `UUID`, `VARCHAR`, `SMALLINT`, `JSONB`, `TIMESTAMPTZ` | PK `id`, FK `users(id)` | NO | `(actor_id, idempotency_key, request_method, request_path)` | `NOW()` | `expires_at_utc > created_at_utc`; caches `Idempotency-Key` responses (`NFR-012`) |
| `platform_policy_configs` | `id`, `seat_hold_minutes`, `max_passengers_per_booking`, `booking_cutoff_minutes`, `cancellation_deadline_hours`, `full_refund_hours`, `partial_refund_percent`, `is_active`, `updated_by_admin_id` | `UUID`, `SMALLINT`, `BOOLEAN` | PK `id`, FK `users(id)` | NO | Partial active `(is_active)` | `10, 5, 60, 24, 48, 80, TRUE` | `1..60m`, `1..5` pax, `15..360m`, `1..168h` (`FR-097`, `OD-001`–`OD-005`) |
| `audit_logs` | `id`, `actor_id`, `actor_role`, `operator_id`, `action_type`, `target_entity_type`, `target_entity_id`, `ip_address`, `change_metadata`, `created_at_utc` | `UUID`, `user_role`, `VARCHAR(60)`, `INET`, `JSONB`, `TIMESTAMPTZ` | PK `id`, FK `users`, `operators` | `actor_id`, `actor_role`, `operator_id`, `target_entity_id`, `ip_address` YES | NO | `'{}'::jsonb`, `NOW()` | Append-only immutability trigger (`FR-099`–`FR-102`) |

---

## 3. Relationship Explanations

* **Tenant-Scoped Ownership Chains (`operators` $\rightarrow$ `users`, `buses`, `direct_routes`, `trips`):** Every operational table carries `operator_id` and uses composite foreign keys (e.g., `trips(bus_id, operator_id)` $\rightarrow$ `buses(id, operator_id)`). Even if an application bug supplied a valid bus ID belonging to Operator B while creating a trip for Operator A, PostgreSQL rejects the write immediately.
* **Bus Layout to Trip Seat Materialization (`buses` 1:N `bus_seat_templates` 1:N `trip_seat_inventory`):** A bus owns its static grid template (`ON DELETE CASCADE`). When a trip is created, bookable `SEAT` cells are copied into `trip_seat_inventory` (`ON DELETE RESTRICT` against `trips`), isolating live trip availability from future layout changes on other trips.
* **Hold-to-Booking Transition (`seat_holds` 1:0..1 `bookings`):** A `SeatHold` exists before the passenger finishes entering traveler details. Once submitted, `bookings.seat_hold_id` (`UNIQUE`) links the parent booking 1-to-1 to its originating hold while `trip_seat_inventory.seat_hold_id` locks the 1–5 seats atomically.
* **Multi-Passenger 1-to-1 Ticketing (`bookings` 1:1..5 `booking_passengers` 1:0..1 `electronic_tickets`):** Every traveler-seat row receives zero tickets while unpaid/expired and exactly one ticket upon confirmation, enforced via `UNIQUE (booking_passenger_id)` on `electronic_tickets`.
* **Decoupled Payment & Refund Lineage (`bookings` 1:0..N `payment_transactions` 1:0..N `refund_transactions`):** Separating payment rows from bookings allows failed checkout retries (`FR-056`) and preserves independent status lifecycles (`BR-039`). Every refund references both its originating payment and parent booking via composite FK `(payment_id, booking_id, operator_id)`.
* **Verification & Conflict Provenance (`offline_verification_records` 1:0..1 `ticket_verification_logs` / `sync_conflict_records`):** Clean offline uploads create a central `ticket_verification_logs` row referencing `offline_log_uuid`; colliding offline uploads leave central ticket state untouched and spawn a `sync_conflict_records` row referencing both the conflicting offline record and the original primary verification log.

---

## 4. Constraint Catalog (13 Critical Database Rules)

| # | Critical Database Rule | Physical PostgreSQL Enforcement Mechanism |
|---|---|---|
| 1 | **Operator tenant isolation** | `operator_id` on all tenant tables + `chk_user_role_operator_scope` + composite tenant FKs (`fk_trips_bus_same_operator`, `fk_trips_route_same_operator`, `fk_sta_*_tenant`, `fk_tvl_*_tenant`, `fk_scr_*_tenant`) (`BR-005`, `FR-014`). |
| 2 | **Unique bus registration numbers** | `UNIQUE (plate_number)` on `buses` (`BR-010`, `FR-019`). |
| 3 | **Distinct route origin and destination** | `CHECK (origin_location_id <> destination_location_id)` + partial unique index `uq_active_direct_route_per_operator` (`BR-014`, `BR-015`). |
| 4 | **Valid trip-to-bus and trip-to-route relationships** | Composite FKs to `buses(id, operator_id)` and `direct_routes(id, operator_id)` + `excl_bus_no_overlapping_trips` GiST exclusion constraint (`BR-017`, `BR-018`). |
| 5 | **No duplicate active seat allocations on same trip** | Primary `UNIQUE (trip_id, seat_label)` on `trip_seat_inventory` with `SELECT ... FOR UPDATE` locking + secondary partial unique index `uq_bp_active_trip_seat_allocation` on `booking_passengers` (`BR-026`, `NFR-027`). |
| 6 | **Booking containing 1–5 traveler-seat assignments** | `CHECK (seat_count BETWEEN 1 AND 5)` on `seat_holds` and `bookings` + deferred constraint trigger `trg_verify_booking_passenger_count` (`BR-031`, `BR-036`, `OD-002`). |
| 7 | **One individual ticket per traveler-seat assignment** | `UNIQUE (booking_passenger_id)` + composite FK `fk_ticket_bp_context` on `electronic_tickets` (`BR-050`). |
| 8 | **Unique ticket identifiers** | `UNIQUE (ticket_code)` and `PRIMARY KEY (id)` on `electronic_tickets` (`BR-051`). |
| 9 | **Separate booking and payment statuses** | Independent `booking_status` ENUM on `bookings` and `payment_status` ENUM on `payment_transactions` (`BR-039`, `NFR-029`). |
| 10 | **Idempotent payment transaction references** | `UNIQUE (merchant_tx_ref)` and `UNIQUE (gateway_tx_id)` + partial unique index `uq_single_settled_payment_per_booking` (`BR-044`, `BR-045`, `NFR-012`). |
| 11 | **Immutable financial and audit history** | `trg_audit_logs_immutable` (blocks `UPDATE`/`DELETE`), `trg_no_delete_*` (blocks `DELETE` on bookings/payments/refunds/tickets/logs), `trg_protect_payment_immutability` (locks amount/currency/ref), `trg_enforce_refund_ceiling` (`BR-040`, `BR-049`, `BR-071`, `BR-073`). |
| 12 | **Offline verification event persistence** | `offline_verification_records` keyed by client-generated `log_uuid` PK with `offline_sync_status` ENUM and `offline_log_uuid` unique link on `ticket_verification_logs` (`BR-061`, `BR-064`). |
| 13 | **Synchronization conflict tracking** | `sync_conflict_records` with `conflict_type` (`DUPLICATE_CONFLICT`, `CANCELLED_CONFLICT`), `UNIQUE (offline_log_uuid)`, and `chk_scr_resolution_completeness` (`BR-065`, `OD-008`). |

---

## 5. Indexing Strategy

| Workload | Index Name & Definition | Why It Is Necessary |
|---|---|---|
| **Route origin/destination lookup** | `idx_routes_origin_dest_active` on `direct_routes(origin_location_id, destination_location_id, operator_id) WHERE is_active = TRUE` | Resolves matching active direct routes for a passenger's chosen city pair in $O(\log N)$ via index-only scan (`FR-036`). |
| **Trip search & departure date** | `idx_trips_search_published` on `trips(route_id, departure_time_utc, operator_id) WHERE status = 'PUBLISHED'` | Joins directly from matched `route_id` and filters by EAT calendar day range and 1-hour cutoff without scanning `DRAFT`/`CANCELLED`/`COMPLETED` trips, meeting p95 $\le 2.5\text{s}$ over $10,000+$ trips (`NFR-008`). |
| **Seat availability & hold expiry** | `idx_tsi_trip_status` on `trip_seat_inventory(trip_id, status)` + `idx_tsi_expired_holds` on `trip_seat_inventory(hold_expires_at_utc) WHERE status = 'HELD'` | Accelerates real-time `AVAILABLE` seat counts during search (`FR-037`) and lets the background scheduler sweep expired holds within $\le 60\text{s}$ (`NFR-010`) without scanning `BOOKED` rows. |
| **Booking lookup** | `bookings_booking_reference_key` (unique B-tree) + `idx_bookings_passenger_status_created` on `bookings(passenger_id, status, created_at_utc DESC)` | Supports $O(\log N)$ human-readable reference lookup and paginated passenger booking history tabs (`FR-008`, `FR-052`). |
| **Ticket ID lookup** | `electronic_tickets_ticket_code_key` (unique B-tree) + `idx_tickets_trip_status` on `electronic_tickets(trip_id, status)` | Enables sub-millisecond online QR/manual `ticket_code` verification (`NFR-009` p95 $\le 1.0\text{s}$) and fast manifest export (`FR-035`, `FR-078`). |
| **Payment references & reconciliation** | `payment_transactions_merchant_tx_ref_key` (unique) + `idx_payments_reconciliation_queue` on `payment_transactions(status, initiated_at_utc DESC) WHERE status = 'RECONCILIATION_REQUIRED'` | Guarantees instant webhook idempotency lookup by `merchant_tx_ref` (`FR-059`) and fast Admin reconciliation queue loading (`FR-096`). |
| **Operator-specific reporting** | `idx_trips_operator_departure`, `idx_bookings_operator_created`, `idx_payments_operator_status_verified`, `idx_refunds_operator_status_completed` | Leading `operator_id` key guarantees tenant-scoped range scans for gross revenue, completed refunds, net revenue, and occupancy exports (`FR-091`–`FR-094`, `BR-072`). |
| **Offline synchronization & conflicts** | `offline_verification_records_pkey` (`log_uuid`) + `idx_ovr_operator_sync_status` + `idx_scr_operator_unresolved` | Makes idempotent batch deduplication instantaneous (`NFR-012`) and powers the Operator Manager's unresolved conflict alert queue (`FR-082`). |
| **Audit & notification pipelines** | `idx_audit_logs_operator_action_time`, `idx_audit_logs_actor_time`, `idx_notifications_pending_retry` | Prevents full-table scans on growing append-only audit logs (`FR-101`) and keeps async notification workers scanning only `QUEUED` rows (`FR-090`). |

---

## 6. Transaction and Concurrency Design

### 6.1 Seat Reservation Concurrency Strategy
* **Chosen Strategy — `READ COMMITTED` + Pessimistic Row-Level Locking (`SELECT ... FOR UPDATE`) in Deterministic Order + Secondary Partial Unique Index:**
  * Locks only the exact $1$–$5$ `trip_seat_inventory` rows requested (`ORDER BY id ASC` to guarantee zero deadlocks when two users select overlapping seats in opposite order, e.g., `[2A, 2B]` vs. `[2B, 2A]`).
  * Lazily releases expired holds (`status = 'HELD' AND hold_expires_at_utc <= NOW()`) inside the locked transaction so stale holds never block a valid buyer (`NFR-010`).
  * Backed by `uq_bp_active_trip_seat_allocation` as a hard physical safety net (`NFR-027`).

### 6.2 Atomic Multi-Seat Hold Sequence & Rollback Behavior
1. `BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;`
2. Verify `trips.status = 'PUBLISHED'`, `operators.status = 'APPROVED'`, and `NOW() < trips.departure_time_utc - INTERVAL '60 minutes'` (`OD-003`). If violated $\rightarrow$ `ROLLBACK` (`409 Conflict`).
3. Lock requested rows deterministically: `SELECT id, status, seat_hold_id, hold_expires_at_utc FROM trip_seat_inventory WHERE trip_id = $1 AND id = ANY($2::uuid[]) ORDER BY id ASC FOR UPDATE;`
4. Lazily expire any locked row where `status = 'HELD' AND hold_expires_at_utc <= NOW()`.
5. If **any** locked row is not `AVAILABLE`, execute `ROLLBACK` immediately (all-or-nothing, `BR-032`) and return `409 Conflict`.
6. Insert `seat_holds` (`expires_at_utc = NOW() + INTERVAL '10 minutes'`), update all locked `trip_seat_inventory` rows to `HELD`, and `COMMIT`.

### 6.3 Payment and Ticket Integrity Guarantees
* **Idempotent Webhook Processing (`BR-045`, `NFR-012`):** Locks `payment_transactions` by unique `merchant_tx_ref` (`FOR UPDATE`). If already terminal (`SUCCESSFUL`, `RECONCILIATION_REQUIRED`, `PARTIALLY_REFUNDED`, `REFUNDED`), commits with zero mutations and returns HTTP `200 OK`.
* **Atomic Confirmation & Late-Payment Protection (`FR-060`, `FR-061`, `BR-033`):** Locks `bookings`, `seat_holds`, and `trip_seat_inventory` rows (`ORDER BY id ASC FOR UPDATE`). If seats remain held for this booking, sets `SUCCESSFUL` / `CONFIRMED` / `BOOKED` and inserts all $N$ `electronic_tickets` in one atomic transaction. If the hold expired and seats were re-allocated, flags `RECONCILIATION_REQUIRED`, preserves the new owner's seats, and queues a `100%` refund.
* **Zero Duplicate Tickets (`BR-050`, `BR-051`):** `UNIQUE (booking_passenger_id)` physically prevents duplicate ticket issuance per traveler-seat pair.
* **Non-Over-Refunding (`BR-049`):** Composite FK `fk_refund_payment_context` plus trigger `trg_enforce_refund_ceiling` (`FOR UPDATE` on parent payment) guarantees cumulative refunds never exceed `payment_transactions.amount_etb`. **Update-Order Invariant:** Transactions completing a refund must `UPDATE refund_transactions` (`PENDING` $\rightarrow$ `COMPLETED`) **before** setting `payment_transactions.status = 'REFUNDED'`, because the trigger rejects mutations on already `'REFUNDED'` payments.
* **Cross-Operator Verification Audit (`BR-057`, `FR-072`):** When Operator A verifies a QR belonging to Operator B (`WRONG_OPERATOR`) or an unknown ticket (`NOT_FOUND`), verification logs store `ticket_id = NULL` alongside `raw_ticket_code` so composite FK `fk_tvl_ticket_tenant` / `fk_ovr_ticket_tenant` preserves cross-tenant isolation without blocking audit capture.

---

## 7. Database-to-Requirement Traceability

| Database Tables / Constraints / Mechanisms | Functional Requirements (SRS) | Business Rules (BRS) | NFRs & Locked Decisions |
|---|---|---|---|
| `users`, `passenger_profiles`, `refresh_tokens`, `verification_tokens`, `operators`, `chk_user_role_operator_scope` | `FR-001`–`FR-018`, `FR-098`, `FR-106` | `BR-001`–`BR-008`, `BR-074` | `NFR-001`, `NFR-002`, `NFR-022`, `NFR-023`, `CD-04` |
| `locations`, `direct_routes`, `buses`, `bus_seat_templates`, `trips`, `staff_trip_assignments`, `excl_bus_no_overlapping_trips` | `FR-017`, `FR-019`–`FR-043`, `FR-107` | `BR-009`–`BR-025`, `BR-056` | `NFR-008`, `CD-07`, `OD-003`, `ASM-03` |
| `seat_holds`, `trip_seat_inventory`, `bookings`, `booking_passengers`, `trg_verify_booking_passenger_count`, `uq_bp_active_trip_seat_allocation` | `FR-044`–`FR-052`, `FR-083`–`FR-084` | `BR-026`–`BR-040`, `BR-066` | `NFR-010`, `NFR-027`, `NFR-028`, `NFR-029`, `OD-001`, `OD-002`, `OD-004`, `OD-009` |
| `payment_transactions`, `refund_transactions`, `uq_single_settled_payment_per_booking`, `trg_protect_payment_immutability`, `trg_enforce_refund_ceiling` | `FR-053`–`FR-061`, `FR-085`–`FR-086`, `FR-091`–`FR-096` | `BR-039`, `BR-041`–`BR-049`, `BR-067`, `BR-071`, `BR-072` | `NFR-006`, `NFR-012`, `NFR-028`, `NFR-029`, `CD-05`, `OD-005`, `OD-006` |
| `electronic_tickets`, `offline_sync_packages`, `offline_verification_records`, `ticket_verification_logs`, `sync_conflict_records` | `FR-062`–`FR-082` | `BR-050`–`BR-065` | `NFR-004`, `NFR-009`, `NFR-012`, `NFR-015`, `NFR-030`, `NFR-031`, `NFR-033`, `CD-06`, `CD-08`, `OD-008` |
| `notification_records`, `platform_policy_configs`, `audit_logs`, `trg_audit_logs_immutable` | `FR-087`–`FR-090`, `FR-095`, `FR-097`, `FR-099`–`FR-102`, `FR-107` | `BR-068`–`BR-070`, `BR-073`, `BR-074` | `NFR-011`, `NFR-028`, `NFR-032`, `OD-010`, `ASM-02` |