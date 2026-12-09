-- ============================================================================
-- BusTicket Ethiopia — Physical PostgreSQL Schema (v1.0)
-- Target Engine: PostgreSQL 15+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ============================================================================
-- 1. ENUMERATED DOMAIN TYPES
-- ============================================================================

CREATE TYPE user_role AS ENUM (
    'PASSENGER', 'OPERATOR_MANAGER', 'OPERATOR_STAFF', 'SYSTEM_ADMIN'
);

CREATE TYPE user_status AS ENUM (
    'PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'INACTIVE'
);

CREATE TYPE operator_status AS ENUM (
    'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'
);

CREATE TYPE language_code AS ENUM ('en', 'am');

CREATE TYPE token_purpose AS ENUM ('ACCOUNT_VERIFICATION', 'PASSWORD_RESET');

CREATE TYPE bus_status AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

CREATE TYPE seat_cell_type AS ENUM ('SEAT', 'AISLE', 'DRIVER', 'DOOR', 'EMPTY');

CREATE TYPE seat_position_type AS ENUM ('WINDOW', 'AISLE', 'MIDDLE');

CREATE TYPE trip_status AS ENUM (
    'DRAFT', 'PUBLISHED', 'DEPARTED', 'COMPLETED', 'CANCELLED'
);

CREATE TYPE seat_status AS ENUM ('AVAILABLE', 'HELD', 'BOOKED');

CREATE TYPE seat_hold_status AS ENUM ('ACTIVE', 'CONSUMED', 'EXPIRED', 'RELEASED');

CREATE TYPE booking_status AS ENUM (
    'PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'COMPLETED'
);

CREATE TYPE payment_status AS ENUM (
    'PENDING', 'SUCCESSFUL', 'FAILED', 'RECONCILIATION_REQUIRED',
    'PARTIALLY_REFUNDED', 'REFUNDED'
);

CREATE TYPE refund_status AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

CREATE TYPE ticket_status AS ENUM ('ACTIVE', 'USED', 'CANCELLED', 'EXPIRED');

CREATE TYPE verification_mode AS ENUM ('ONLINE', 'OFFLINE_SYNC');

CREATE TYPE offline_sync_status AS ENUM (
    'PENDING_SYNC', 'SYNCED', 'DUPLICATE_CONFLICT', 'CANCELLED_CONFLICT', 'REJECTED', 'RESOLVED'
);

CREATE TYPE conflict_type AS ENUM ('DUPLICATE_CONFLICT', 'CANCELLED_CONFLICT');

CREATE TYPE notification_channel AS ENUM ('FCM_PUSH', 'EMAIL');

CREATE TYPE notification_status AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- ============================================================================
-- 2. AUTHENTICATION, USERS & OPERATORS
-- ============================================================================

CREATE TABLE operators (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    legal_name              VARCHAR(150)    NOT NULL UNIQUE,
    license_number          VARCHAR(80)     NOT NULL UNIQUE,
    contact_email           VARCHAR(255)    NOT NULL,
    contact_phone           VARCHAR(20)     NOT NULL,
    headquarters_address    TEXT,
    status                  operator_status NOT NULL DEFAULT 'PENDING_APPROVAL',
    rejection_reason        TEXT,
    approved_by_admin_id    UUID,
    approved_at_utc         TIMESTAMPTZ,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_operator_rejection_reason CHECK (
        status <> 'REJECTED' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0)
    )
);

CREATE TABLE users (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id             UUID            REFERENCES operators(id) ON DELETE RESTRICT,
    full_name               VARCHAR(120)    NOT NULL,
    email                   VARCHAR(255)    UNIQUE,
    phone_number            VARCHAR(20)     UNIQUE,
    password_hash           TEXT            NOT NULL,
    role                    user_role       NOT NULL,
    status                  user_status     NOT NULL DEFAULT 'PENDING_VERIFICATION',
    preferred_language      language_code   NOT NULL DEFAULT 'en',
    employee_code           VARCHAR(40),
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_user_contact_present CHECK (
        email IS NOT NULL OR phone_number IS NOT NULL
    ),
    CONSTRAINT chk_user_role_operator_scope CHECK (
        (role IN ('OPERATOR_MANAGER', 'OPERATOR_STAFF') AND operator_id IS NOT NULL)
        OR (role IN ('PASSENGER', 'SYSTEM_ADMIN') AND operator_id IS NULL)
    ),
    CONSTRAINT uq_users_id_operator UNIQUE (id, operator_id)
);

ALTER TABLE operators
    ADD CONSTRAINT fk_operators_approved_by_admin
    FOREIGN KEY (approved_by_admin_id) REFERENCES users(id) ON DELETE RESTRICT;

CREATE TABLE passenger_profiles (
    user_id                 UUID            PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
    fcm_device_token        TEXT,
    email_verified          BOOLEAN         NOT NULL DEFAULT FALSE,
    notify_via_push         BOOLEAN         NOT NULL DEFAULT TRUE,
    notify_via_email        BOOLEAN         NOT NULL DEFAULT TRUE,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE TABLE refresh_tokens (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_family_id         UUID            NOT NULL DEFAULT gen_random_uuid(),
    token_hash              VARCHAR(255)    NOT NULL UNIQUE,
    expires_at_utc          TIMESTAMPTZ     NOT NULL,
    revoked_at_utc          TIMESTAMPTZ,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_refresh_expiry CHECK (expires_at_utc > created_at_utc)
);

CREATE TABLE verification_tokens (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose                 token_purpose   NOT NULL,
    code_hash               VARCHAR(255)    NOT NULL,
    attempt_count           SMALLINT        NOT NULL DEFAULT 0,
    expires_at_utc          TIMESTAMPTZ     NOT NULL,
    used_at_utc             TIMESTAMPTZ,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_verif_token_expiry CHECK (expires_at_utc > created_at_utc),
    CONSTRAINT chk_verif_attempt_count CHECK (attempt_count >= 0)
);

-- ============================================================================
-- 3. TRANSPORTATION (LOCATIONS, ROUTES, BUSES, TRIPS, SEATS)
-- ============================================================================

CREATE TABLE locations (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en                 VARCHAR(120)    NOT NULL,
    name_am                 VARCHAR(120)    NOT NULL,
    region                  VARCHAR(100)    NOT NULL,
    terminal_name_en        VARCHAR(150)    NOT NULL,
    terminal_name_am        VARCHAR(150)    NOT NULL,
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_locations_en_terminal UNIQUE (name_en, terminal_name_en)
);

CREATE TABLE direct_routes (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id             UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    origin_location_id      UUID            NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
    destination_location_id UUID            NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
    estimated_duration_min  INTEGER         NOT NULL,
    distance_km             NUMERIC(7,2),
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_route_distinct_locations CHECK (origin_location_id <> destination_location_id),
    CONSTRAINT chk_route_positive_duration CHECK (estimated_duration_min > 0),
    CONSTRAINT chk_route_positive_distance CHECK (distance_km IS NULL OR distance_km > 0),
    CONSTRAINT uq_direct_routes_id_operator UNIQUE (id, operator_id)
);

CREATE UNIQUE INDEX uq_active_direct_route_per_operator
    ON direct_routes (operator_id, origin_location_id, destination_location_id)
    WHERE is_active = TRUE;

CREATE TABLE buses (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id             UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    plate_number            VARCHAR(30)     NOT NULL UNIQUE,
    model                   VARCHAR(100)    NOT NULL,
    bus_class               VARCHAR(50)     NOT NULL,
    total_capacity          INTEGER         NOT NULL,
    grid_rows               SMALLINT,
    grid_columns            SMALLINT,
    status                  bus_status      NOT NULL DEFAULT 'ACTIVE',
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_bus_positive_capacity CHECK (total_capacity BETWEEN 10 AND 80),
    CONSTRAINT chk_bus_grid_dimensions CHECK (
        (grid_rows IS NULL AND grid_columns IS NULL)
        OR (grid_rows BETWEEN 1 AND 25 AND grid_columns BETWEEN 3 AND 6)
    ),
    CONSTRAINT uq_buses_id_operator UNIQUE (id, operator_id)
);

CREATE TABLE bus_seat_templates (
    id                      UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    bus_id                  UUID                NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
    seat_label              VARCHAR(10),
    row_number              SMALLINT            NOT NULL,
    col_number              SMALLINT            NOT NULL,
    cell_type               seat_cell_type      NOT NULL,
    position_type           seat_position_type,
    CONSTRAINT chk_seat_grid_positive CHECK (row_number > 0 AND col_number > 0),
    CONSTRAINT chk_seat_label_required CHECK (
        (cell_type = 'SEAT' AND seat_label IS NOT NULL AND length(trim(seat_label)) > 0)
        OR (cell_type <> 'SEAT' AND seat_label IS NULL)
    ),
    CONSTRAINT chk_seat_position_type CHECK (
        (cell_type = 'SEAT' AND position_type IS NOT NULL)
        OR (cell_type <> 'SEAT' AND position_type IS NULL)
    ),
    CONSTRAINT uq_bus_grid_coord UNIQUE (bus_id, row_number, col_number)
);

CREATE UNIQUE INDEX uq_bus_bookable_seat_label
    ON bus_seat_templates (bus_id, seat_label)
    WHERE cell_type = 'SEAT';

CREATE TABLE trips (
    id                          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id                 UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    route_id                    UUID            NOT NULL,
    bus_id                      UUID            NOT NULL,
    departure_time_utc          TIMESTAMPTZ     NOT NULL,
    estimated_arrival_time_utc  TIMESTAMPTZ     NOT NULL,
    base_fare_etb               NUMERIC(10,2)   NOT NULL,
    status                      trip_status     NOT NULL DEFAULT 'DRAFT',
    cancellation_reason         TEXT,
    created_at_utc              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at_utc              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_trips_route_same_operator
        FOREIGN KEY (route_id, operator_id) REFERENCES direct_routes(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_trips_bus_same_operator
        FOREIGN KEY (bus_id, operator_id) REFERENCES buses(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_trip_time_order CHECK (estimated_arrival_time_utc > departure_time_utc),
    CONSTRAINT chk_trip_positive_fare CHECK (base_fare_etb > 0),
    CONSTRAINT chk_trip_cancel_reason CHECK (
        status <> 'CANCELLED' OR (cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) > 0)
    ),
    CONSTRAINT excl_bus_no_overlapping_trips EXCLUDE USING gist (
        bus_id WITH =,
        tstzrange(departure_time_utc, estimated_arrival_time_utc, '[)') WITH &&
    ) WHERE (status <> 'CANCELLED'),
    CONSTRAINT uq_trips_id_operator UNIQUE (id, operator_id)
);

CREATE TABLE staff_trip_assignments (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id                 UUID            NOT NULL,
    staff_user_id           UUID            NOT NULL,
    operator_id             UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    assigned_by_manager_id  UUID            NOT NULL,
    assigned_at_utc         TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_sta_trip_tenant
        FOREIGN KEY (trip_id, operator_id) REFERENCES trips(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sta_staff_tenant
        FOREIGN KEY (staff_user_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sta_manager_tenant
        FOREIGN KEY (assigned_by_manager_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_active_staff_trip_assignment
    ON staff_trip_assignments (trip_id, staff_user_id)
    WHERE is_active = TRUE;

-- ============================================================================
-- 4. SEAT RESERVATION & MULTI-PASSENGER BOOKING
-- ============================================================================

CREATE TABLE seat_holds (
    id                      UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    passenger_id            UUID                NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    trip_id                 UUID                NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
    seat_count              SMALLINT            NOT NULL,
    seat_labels             TEXT[]              NOT NULL DEFAULT '{}',
    status                  seat_hold_status    NOT NULL DEFAULT 'ACTIVE',
    expires_at_utc          TIMESTAMPTZ         NOT NULL,
    released_at_utc         TIMESTAMPTZ,
    created_at_utc          TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_hold_seat_count CHECK (seat_count BETWEEN 1 AND 5),
    CONSTRAINT chk_hold_expiry CHECK (expires_at_utc > created_at_utc)
);

CREATE TABLE trip_seat_inventory (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id                 UUID            NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
    -- Nullable ON DELETE SET NULL so layout rebuilds on buses with only past COMPLETED/CANCELLED trips never fail.
    seat_template_id        UUID            REFERENCES bus_seat_templates(id) ON DELETE SET NULL,
    seat_label              VARCHAR(10)     NOT NULL,
    status                  seat_status     NOT NULL DEFAULT 'AVAILABLE',
    seat_hold_id            UUID            REFERENCES seat_holds(id) ON DELETE SET NULL,
    hold_expires_at_utc     TIMESTAMPTZ,
    version                 INTEGER         NOT NULL DEFAULT 1,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tsi_trip_seat_label UNIQUE (trip_id, seat_label),
    CONSTRAINT uq_tsi_trip_template UNIQUE (trip_id, seat_template_id),
    CONSTRAINT uq_tsi_id_trip UNIQUE (id, trip_id),
    CONSTRAINT chk_tsi_state_consistency CHECK (
        (status = 'AVAILABLE' AND seat_hold_id IS NULL AND hold_expires_at_utc IS NULL)
        OR (status = 'HELD' AND seat_hold_id IS NOT NULL AND hold_expires_at_utc IS NOT NULL)
        OR (status = 'BOOKED' AND hold_expires_at_utc IS NULL)
    )
);

CREATE TABLE bookings (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_reference       VARCHAR(20)     NOT NULL UNIQUE,
    passenger_id            UUID            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    trip_id                 UUID            NOT NULL,
    operator_id             UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    seat_hold_id            UUID            UNIQUE REFERENCES seat_holds(id) ON DELETE RESTRICT,
    seat_count              SMALLINT        NOT NULL,
    unit_fare_etb           NUMERIC(10,2)   NOT NULL,
    total_amount_etb        NUMERIC(10,2)   NOT NULL,
    status                  booking_status  NOT NULL DEFAULT 'PENDING_PAYMENT',
    cancellation_reason     TEXT,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    confirmed_at_utc        TIMESTAMPTZ,
    cancelled_at_utc        TIMESTAMPTZ,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_bookings_trip_tenant
        FOREIGN KEY (trip_id, operator_id) REFERENCES trips(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_booking_seat_count CHECK (seat_count BETWEEN 1 AND 5),
    CONSTRAINT chk_booking_fare_math CHECK (
        unit_fare_etb > 0 AND total_amount_etb = unit_fare_etb * seat_count
    ),
    CONSTRAINT uq_bookings_id_trip_operator UNIQUE (id, trip_id, operator_id)
);

CREATE TABLE booking_passengers (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id              UUID            NOT NULL,
    trip_id                 UUID            NOT NULL,
    operator_id             UUID            NOT NULL,
    trip_seat_id            UUID            NOT NULL,
    seat_label              VARCHAR(10)     NOT NULL,
    traveler_full_name      VARCHAR(120)    NOT NULL,
    traveler_phone          VARCHAR(20)     NOT NULL,
    id_reference            VARCHAR(64),
    is_active_allocation    BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_bp_booking_context
        FOREIGN KEY (booking_id, trip_id, operator_id)
        REFERENCES bookings(id, trip_id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_bp_seat_same_trip
        FOREIGN KEY (trip_seat_id, trip_id)
        REFERENCES trip_seat_inventory(id, trip_id) ON DELETE RESTRICT,
    CONSTRAINT uq_bp_booking_seat UNIQUE (booking_id, trip_seat_id),
    CONSTRAINT uq_bp_id_booking_context UNIQUE (id, booking_id, trip_id, operator_id)
);

CREATE UNIQUE INDEX uq_bp_active_trip_seat_allocation
    ON booking_passengers (trip_id, trip_seat_id)
    WHERE is_active_allocation = TRUE;

-- ============================================================================
-- 5. PAYMENTS & REFUNDS (INDEPENDENT LIFECYCLE)
-- ============================================================================

CREATE TABLE payment_transactions (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id              UUID            NOT NULL,
    trip_id                 UUID            NOT NULL,
    operator_id             UUID            NOT NULL,
    merchant_tx_ref         VARCHAR(64)     NOT NULL UNIQUE,
    gateway_tx_id           VARCHAR(100)    UNIQUE,
    provider                VARCHAR(30)     NOT NULL DEFAULT 'CHAPA',
    amount_etb              NUMERIC(10,2)   NOT NULL,
    currency                CHAR(3)         NOT NULL DEFAULT 'ETB',
    status                  payment_status  NOT NULL DEFAULT 'PENDING',
    checkout_url            TEXT,
    failure_reason          TEXT,
    initiated_at_utc        TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    verified_at_utc         TIMESTAMPTZ,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_payment_booking_context
        FOREIGN KEY (booking_id, trip_id, operator_id)
        REFERENCES bookings(id, trip_id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_payment_amount_currency CHECK (amount_etb > 0 AND currency = 'ETB'),
    CONSTRAINT uq_payment_id_booking_operator UNIQUE (id, booking_id, operator_id)
);

CREATE UNIQUE INDEX uq_single_settled_payment_per_booking
    ON payment_transactions (booking_id)
    WHERE status IN ('SUCCESSFUL', 'PARTIALLY_REFUNDED', 'REFUNDED');

CREATE TABLE refund_transactions (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id              UUID            NOT NULL,
    booking_id              UUID            NOT NULL,
    operator_id             UUID            NOT NULL,
    amount_etb              NUMERIC(10,2)   NOT NULL,
    refund_percent          SMALLINT        NOT NULL,
    reason                  TEXT            NOT NULL,
    status                  refund_status   NOT NULL DEFAULT 'PENDING',
    gateway_refund_ref      VARCHAR(120)    UNIQUE,
    admin_note              TEXT,
    processed_by_admin_id   UUID            REFERENCES users(id) ON DELETE RESTRICT,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    completed_at_utc        TIMESTAMPTZ,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_refund_payment_context
        FOREIGN KEY (payment_id, booking_id, operator_id)
        REFERENCES payment_transactions(id, booking_id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_refund_amount CHECK (amount_etb > 0),
    CONSTRAINT chk_refund_tier CHECK (refund_percent BETWEEN 1 AND 100)
);

-- ============================================================================
-- 6. INDIVIDUAL ELECTRONIC TICKETS, VERIFICATION & OFFLINE SYNC
-- ============================================================================

CREATE TABLE electronic_tickets (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_code             VARCHAR(24)     NOT NULL UNIQUE,
    booking_id              UUID            NOT NULL,
    booking_passenger_id    UUID            NOT NULL UNIQUE,
    trip_id                 UUID            NOT NULL,
    operator_id             UUID            NOT NULL,
    seat_label              VARCHAR(10)     NOT NULL,
    traveler_name           VARCHAR(120)    NOT NULL,
    qr_payload              TEXT            NOT NULL,
    qr_signature            TEXT            NOT NULL,
    status                  ticket_status   NOT NULL DEFAULT 'ACTIVE',
    issued_at_utc           TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    used_at_utc             TIMESTAMPTZ,
    updated_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ticket_bp_context
        FOREIGN KEY (booking_passenger_id, booking_id, trip_id, operator_id)
        REFERENCES booking_passengers(id, booking_id, trip_id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT uq_tickets_id_operator UNIQUE (id, operator_id)
);

CREATE TABLE offline_sync_packages (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id                 UUID            NOT NULL,
    operator_id             UUID            NOT NULL,
    staff_user_id           UUID            NOT NULL,
    ticket_count            INTEGER         NOT NULL,
    manifest_checksum       VARCHAR(64)     NOT NULL,
    generated_at_utc        TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    purge_after_utc         TIMESTAMPTZ     NOT NULL,
    CONSTRAINT fk_osp_trip_tenant
        FOREIGN KEY (trip_id, operator_id) REFERENCES trips(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_osp_staff_tenant
        FOREIGN KEY (staff_user_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_osp_ticket_count CHECK (ticket_count >= 0)
);

CREATE TABLE offline_verification_records (
    log_uuid                UUID                PRIMARY KEY,
    -- Nullable: leave NULL (recording raw_ticket_code) on WRONG_OPERATOR / NOT_FOUND attempts so fk_ovr_ticket_tenant is not violated.
    ticket_id               UUID,
    raw_ticket_code         VARCHAR(64)         NOT NULL,
    trip_id                 UUID                NOT NULL,
    operator_id             UUID                NOT NULL,
    staff_user_id           UUID                NOT NULL,
    device_id               VARCHAR(100)        NOT NULL,
    local_outcome           VARCHAR(40)         NOT NULL,
    scanned_at_utc          TIMESTAMPTZ         NOT NULL,
    sync_status             offline_sync_status NOT NULL DEFAULT 'PENDING_SYNC',
    synced_at_utc           TIMESTAMPTZ,
    CONSTRAINT fk_ovr_trip_tenant
        FOREIGN KEY (trip_id, operator_id) REFERENCES trips(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_ovr_staff_tenant
        FOREIGN KEY (staff_user_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_ovr_ticket_tenant
        FOREIGN KEY (ticket_id, operator_id) REFERENCES electronic_tickets(id, operator_id) ON DELETE RESTRICT
);

CREATE TABLE ticket_verification_logs (
    id                      UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Nullable: leave NULL (recording raw_ticket_code) on WRONG_OPERATOR / NOT_FOUND attempts so fk_tvl_ticket_tenant is not violated.
    ticket_id               UUID,
    raw_ticket_code         VARCHAR(64)         NOT NULL,
    trip_id                 UUID                NOT NULL,
    operator_id             UUID                NOT NULL,
    verifier_user_id        UUID                NOT NULL,
    mode                    verification_mode   NOT NULL,
    outcome                 VARCHAR(40)         NOT NULL,
    device_id               VARCHAR(100),
    offline_log_uuid        UUID                UNIQUE REFERENCES offline_verification_records(log_uuid) ON DELETE RESTRICT,
    scanned_at_utc          TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    synced_at_utc           TIMESTAMPTZ,
    CONSTRAINT fk_tvl_trip_tenant
        FOREIGN KEY (trip_id, operator_id) REFERENCES trips(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_tvl_verifier_tenant
        FOREIGN KEY (verifier_user_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_tvl_ticket_tenant
        FOREIGN KEY (ticket_id, operator_id) REFERENCES electronic_tickets(id, operator_id) ON DELETE RESTRICT
);

CREATE TABLE sync_conflict_records (
    id                          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id                 UUID            NOT NULL REFERENCES operators(id) ON DELETE RESTRICT,
    ticket_id                   UUID            NOT NULL,
    offline_log_uuid            UUID            NOT NULL UNIQUE REFERENCES offline_verification_records(log_uuid) ON DELETE RESTRICT,
    primary_verification_log_id UUID            REFERENCES ticket_verification_logs(id) ON DELETE RESTRICT,
    conflict_type               conflict_type   NOT NULL,
    conflicting_device_id       VARCHAR(100)    NOT NULL,
    conflicting_staff_id        UUID            NOT NULL,
    conflicting_scanned_at_utc  TIMESTAMPTZ     NOT NULL,
    is_resolved                 BOOLEAN         NOT NULL DEFAULT FALSE,
    resolution_outcome          VARCHAR(50),
    resolution_note             TEXT,
    resolved_by_manager_id      UUID,
    resolved_at_utc             TIMESTAMPTZ,
    created_at_utc              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scr_ticket_tenant
        FOREIGN KEY (ticket_id, operator_id) REFERENCES electronic_tickets(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_scr_staff_tenant
        FOREIGN KEY (conflicting_staff_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_scr_manager_tenant
        FOREIGN KEY (resolved_by_manager_id, operator_id) REFERENCES users(id, operator_id) ON DELETE RESTRICT,
    CONSTRAINT chk_scr_resolution_completeness CHECK (
        is_resolved = FALSE OR (
            resolution_outcome IS NOT NULL
            AND resolution_note IS NOT NULL
            AND length(trim(resolution_note)) > 0
            AND resolved_by_manager_id IS NOT NULL
            AND resolved_at_utc IS NOT NULL
        )
    )
);

-- ============================================================================
-- 7. NOTIFICATIONS, PLATFORM POLICIES & IMMUTABLE AUDIT LOGS
-- ============================================================================

CREATE TABLE notification_records (
    id                      UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID                 NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    booking_id              UUID                 REFERENCES bookings(id) ON DELETE RESTRICT,
    channel                 notification_channel NOT NULL,
    language                language_code        NOT NULL DEFAULT 'en',
    event_type              VARCHAR(50)          NOT NULL,
    title                   VARCHAR(200)         NOT NULL,
    body                    TEXT                 NOT NULL,
    delivery_status         notification_status  NOT NULL DEFAULT 'QUEUED',
    retry_count             SMALLINT             NOT NULL DEFAULT 0,
    next_attempt_at_utc     TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    last_error              TEXT,
    read_at_utc             TIMESTAMPTZ,
    created_at_utc          TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    sent_at_utc             TIMESTAMPTZ,
    CONSTRAINT chk_notification_retry_bounds CHECK (retry_count BETWEEN 0 AND 3)
);

CREATE TABLE idempotency_keys (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id                UUID            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idempotency_key         UUID            NOT NULL,
    request_method          VARCHAR(10)     NOT NULL,
    request_path            VARCHAR(255)    NOT NULL,
    request_hash            VARCHAR(64)     NOT NULL,
    response_status         SMALLINT        NOT NULL,
    response_body           JSONB           NOT NULL,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    expires_at_utc          TIMESTAMPTZ     NOT NULL,
    CONSTRAINT uq_idempotency_actor_scope UNIQUE (actor_id, idempotency_key, request_method, request_path),
    CONSTRAINT chk_idempotency_expiry CHECK (expires_at_utc > created_at_utc)
);

CREATE TABLE platform_policy_configs (
    id                          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    seat_hold_minutes           SMALLINT        NOT NULL DEFAULT 10,
    max_passengers_per_booking  SMALLINT        NOT NULL DEFAULT 5,
    booking_cutoff_minutes      SMALLINT        NOT NULL DEFAULT 60,
    cancellation_deadline_hours SMALLINT        NOT NULL DEFAULT 24,
    full_refund_hours           SMALLINT        NOT NULL DEFAULT 48,
    partial_refund_percent      SMALLINT        NOT NULL DEFAULT 80,
    is_active                   BOOLEAN         NOT NULL DEFAULT TRUE,
    updated_by_admin_id         UUID            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    updated_at_utc              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_policy_bounds CHECK (
        seat_hold_minutes BETWEEN 1 AND 60
        AND max_passengers_per_booking BETWEEN 1 AND 5
        AND booking_cutoff_minutes BETWEEN 15 AND 360
        AND cancellation_deadline_hours BETWEEN 1 AND 168
        AND full_refund_hours >= cancellation_deadline_hours
        AND partial_refund_percent BETWEEN 0 AND 100
    )
);

CREATE UNIQUE INDEX uq_single_active_platform_policy
    ON platform_policy_configs (is_active)
    WHERE is_active = TRUE;

CREATE TABLE audit_logs (
    id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id                UUID            REFERENCES users(id) ON DELETE RESTRICT,
    actor_role              user_role,
    operator_id             UUID            REFERENCES operators(id) ON DELETE RESTRICT,
    action_type             VARCHAR(60)     NOT NULL,
    target_entity_type      VARCHAR(60)     NOT NULL,
    target_entity_id        UUID,
    ip_address              INET,
    change_metadata         JSONB           NOT NULL DEFAULT '{}'::jsonb,
    created_at_utc          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. DATABASE TRIGGERS FOR IMMUTABILITY & CRITICAL DOMAIN INVARIANTS
-- ============================================================================

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE operations are prohibited.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE OR REPLACE FUNCTION prevent_historical_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Hard deletion is prohibited on %; use lifecycle status transitions.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_no_delete_bookings
    BEFORE DELETE ON bookings FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER trg_no_delete_payments
    BEFORE DELETE ON payment_transactions FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER trg_no_delete_refunds
    BEFORE DELETE ON refund_transactions FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER trg_no_delete_tickets
    BEFORE DELETE ON electronic_tickets FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER trg_no_delete_verification_logs
    BEFORE DELETE ON ticket_verification_logs FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();

CREATE OR REPLACE FUNCTION protect_payment_financial_fields()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.amount_etb <> OLD.amount_etb
       OR NEW.currency <> OLD.currency
       OR NEW.merchant_tx_ref <> OLD.merchant_tx_ref
       OR NEW.booking_id <> OLD.booking_id THEN
        RAISE EXCEPTION 'Financial attributes of payment_transactions are immutable.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_payment_immutability
    BEFORE UPDATE ON payment_transactions
    FOR EACH ROW EXECUTE FUNCTION protect_payment_financial_fields();

-- NOTE: Transaction update order invariant — UPDATE refund_transactions (e.g. PENDING -> COMPLETED)
-- MUST execute BEFORE updating payment_transactions.status to 'REFUNDED', otherwise this trigger rejects the mutation.
CREATE OR REPLACE FUNCTION enforce_refund_ceiling()
RETURNS TRIGGER AS $$
DECLARE
    v_paid_amount   NUMERIC(10,2);
    v_pay_status    payment_status;
    v_existing_sum  NUMERIC(10,2);
BEGIN
    SELECT amount_etb, status INTO v_paid_amount, v_pay_status
    FROM payment_transactions
    WHERE id = NEW.payment_id
    FOR UPDATE;

    IF v_pay_status NOT IN ('SUCCESSFUL', 'RECONCILIATION_REQUIRED', 'PARTIALLY_REFUNDED') THEN
        RAISE EXCEPTION 'Refund cannot be created for payment in status %.', v_pay_status;
    END IF;

    SELECT COALESCE(SUM(amount_etb), 0) INTO v_existing_sum
    FROM refund_transactions
    WHERE payment_id = NEW.payment_id
      AND status IN ('PENDING', 'COMPLETED')
      AND id <> NEW.id;

    IF (v_existing_sum + NEW.amount_etb) > v_paid_amount THEN
        RAISE EXCEPTION 'Cumulative refunds (% ETB) exceed original paid amount (% ETB).',
            (v_existing_sum + NEW.amount_etb), v_paid_amount;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_enforce_refund_ceiling
    BEFORE INSERT OR UPDATE ON refund_transactions
    FOR EACH ROW EXECUTE FUNCTION enforce_refund_ceiling();

CREATE OR REPLACE FUNCTION verify_booking_passenger_count()
RETURNS TRIGGER AS $$
DECLARE
    v_expected SMALLINT;
    v_actual   INTEGER;
BEGIN
    SELECT seat_count INTO v_expected FROM bookings WHERE id = COALESCE(NEW.booking_id, OLD.booking_id);
    SELECT COUNT(*) INTO v_actual FROM booking_passengers WHERE booking_id = COALESCE(NEW.booking_id, OLD.booking_id);

    IF v_actual < 1 OR v_actual > 5 OR v_actual <> v_expected THEN
        RAISE EXCEPTION 'Booking passenger count (%) must match booking.seat_count (%) and be between 1 and 5.',
            v_actual, v_expected;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_verify_booking_passenger_count
    AFTER INSERT OR UPDATE OR DELETE ON booking_passengers
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION verify_booking_passenger_count();

-- ============================================================================
-- 9. PERFORMANCE & WORKLOAD INDEXES
-- ============================================================================

CREATE INDEX idx_routes_origin_dest_active
    ON direct_routes (origin_location_id, destination_location_id, operator_id)
    WHERE is_active = TRUE;

CREATE INDEX idx_trips_search_published
    ON trips (route_id, departure_time_utc, operator_id)
    WHERE status = 'PUBLISHED';

CREATE INDEX idx_trips_operator_departure
    ON trips (operator_id, departure_time_utc DESC, status);

CREATE INDEX idx_tsi_trip_status
    ON trip_seat_inventory (trip_id, status);

CREATE INDEX idx_tsi_expired_holds
    ON trip_seat_inventory (hold_expires_at_utc)
    WHERE status = 'HELD';

CREATE INDEX idx_seat_holds_active_expiry
    ON seat_holds (expires_at_utc)
    WHERE status = 'ACTIVE';

CREATE INDEX idx_bookings_passenger_status_created
    ON bookings (passenger_id, status, created_at_utc DESC);

CREATE INDEX idx_bookings_operator_created
    ON bookings (operator_id, created_at_utc DESC, status);

CREATE INDEX idx_tickets_trip_status
    ON electronic_tickets (trip_id, status);

CREATE INDEX idx_tickets_booking
    ON electronic_tickets (booking_id);

CREATE INDEX idx_payments_operator_status_verified
    ON payment_transactions (operator_id, status, verified_at_utc DESC);

CREATE INDEX idx_payments_reconciliation_queue
    ON payment_transactions (status, initiated_at_utc DESC)
    WHERE status = 'RECONCILIATION_REQUIRED';

CREATE INDEX idx_refunds_operator_status_completed
    ON refund_transactions (operator_id, status, completed_at_utc DESC);

CREATE INDEX idx_ovr_operator_sync_status
    ON offline_verification_records (operator_id, sync_status, scanned_at_utc DESC);

CREATE INDEX idx_scr_operator_unresolved
    ON sync_conflict_records (operator_id, created_at_utc DESC)
    WHERE is_resolved = FALSE;

CREATE INDEX idx_tvl_ticket_scanned
    ON ticket_verification_logs (ticket_id, scanned_at_utc DESC);

CREATE INDEX idx_notifications_pending_retry
    ON notification_records (delivery_status, created_at_utc)
    WHERE delivery_status = 'QUEUED';

CREATE INDEX idx_notifications_user_created
    ON notification_records (user_id, created_at_utc DESC);

CREATE INDEX idx_idempotency_keys_expires
    ON idempotency_keys (expires_at_utc);

CREATE INDEX idx_audit_logs_operator_action_time
    ON audit_logs (operator_id, action_type, created_at_utc DESC);

CREATE INDEX idx_audit_logs_actor_time
    ON audit_logs (actor_id, created_at_utc DESC);

CREATE INDEX idx_refresh_tokens_active_user
    ON refresh_tokens (user_id)
    WHERE revoked_at_utc IS NULL;

CREATE INDEX idx_verification_tokens_user_purpose
    ON verification_tokens (user_id, purpose)
    WHERE used_at_utc IS NULL;