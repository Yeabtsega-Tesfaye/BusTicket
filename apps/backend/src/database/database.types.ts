import type { ColumnType, Generated } from 'kysely';

export type TimestampColumn = ColumnType<
  Date,
  Date | string | undefined,
  Date | string
>;

export type NullableTimestampColumn = ColumnType<
  Date | null,
  Date | string | null | undefined,
  Date | string | null
>;

export type NumericColumn = ColumnType<
  string,
  string | number,
  string | number
>;

export type NullableNumericColumn = ColumnType<
  string | null,
  string | number | null | undefined,
  string | number | null
>;

// ============================================================================
// 1. Enumerated Domain Types (20 PostgreSQL ENUMs)
// ============================================================================

export type UserRole =
  | 'PASSENGER'
  | 'OPERATOR_MANAGER'
  | 'OPERATOR_STAFF'
  | 'SYSTEM_ADMIN';

export type UserStatus =
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'INACTIVE';

export type OperatorStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type LanguageCode = 'en' | 'am';

export type TokenPurpose = 'ACCOUNT_VERIFICATION' | 'PASSWORD_RESET';

export type BusStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';

export type SeatCellType = 'SEAT' | 'AISLE' | 'DRIVER' | 'DOOR' | 'EMPTY';

export type SeatPositionType = 'WINDOW' | 'AISLE' | 'MIDDLE';

export type TripStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'DEPARTED'
  | 'COMPLETED'
  | 'CANCELLED';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export type SeatHoldStatus = 'ACTIVE' | 'CONSUMED' | 'EXPIRED' | 'RELEASED';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED';

export type PaymentStatus =
  | 'PENDING'
  | 'SUCCESSFUL'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED';

export type RefundStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export type TicketStatus = 'ACTIVE' | 'USED' | 'CANCELLED' | 'EXPIRED';

export type VerificationMode = 'ONLINE' | 'OFFLINE_SYNC';

export type OfflineSyncStatus =
  | 'PENDING_SYNC'
  | 'SYNCED'
  | 'DUPLICATE_CONFLICT'
  | 'CANCELLED_CONFLICT'
  | 'REJECTED'
  | 'RESOLVED';

export type ConflictType = 'DUPLICATE_CONFLICT' | 'CANCELLED_CONFLICT';

export type NotificationChannel = 'FCM_PUSH' | 'EMAIL';

export type NotificationStatus = 'QUEUED' | 'SENT' | 'FAILED';

// ============================================================================
// 2. Physical Tables (26 Tables)
// ============================================================================

export interface OperatorsTable {
  id: Generated<string>;
  legal_name: string;
  license_number: string;
  contact_email: string;
  contact_phone: string;
  headquarters_address: string | null;
  status: Generated<OperatorStatus>;
  rejection_reason: string | null;
  approved_by_admin_id: string | null;
  approved_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface UsersTable {
  id: Generated<string>;
  operator_id: string | null;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  password_hash: string;
  role: UserRole;
  status: Generated<UserStatus>;
  preferred_language: Generated<LanguageCode>;
  employee_code: string | null;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface PassengerProfilesTable {
  user_id: string;
  fcm_device_token: string | null;
  email_verified: Generated<boolean>;
  notify_via_push: Generated<boolean>;
  notify_via_email: Generated<boolean>;
  updated_at_utc: TimestampColumn;
}

export interface RefreshTokensTable {
  id: Generated<string>;
  user_id: string;
  token_family_id: Generated<string>;
  token_hash: string;
  expires_at_utc: TimestampColumn;
  revoked_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
}

export interface VerificationTokensTable {
  id: Generated<string>;
  user_id: string;
  purpose: TokenPurpose;
  code_hash: string;
  attempt_count: Generated<number>;
  expires_at_utc: TimestampColumn;
  used_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
}

export interface LocationsTable {
  id: Generated<string>;
  name_en: string;
  name_am: string;
  region: string;
  terminal_name_en: string;
  terminal_name_am: string;
  is_active: Generated<boolean>;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface DirectRoutesTable {
  id: Generated<string>;
  operator_id: string;
  origin_location_id: string;
  destination_location_id: string;
  estimated_duration_min: number;
  distance_km: NullableNumericColumn;
  is_active: Generated<boolean>;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface BusesTable {
  id: Generated<string>;
  operator_id: string;
  plate_number: string;
  model: string;
  bus_class: string;
  total_capacity: number;
  grid_rows: number | null;
  grid_columns: number | null;
  status: Generated<BusStatus>;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface BusSeatTemplatesTable {
  id: Generated<string>;
  bus_id: string;
  seat_label: string | null;
  row_number: number;
  col_number: number;
  cell_type: SeatCellType;
  position_type: SeatPositionType | null;
}

export interface TripsTable {
  id: Generated<string>;
  operator_id: string;
  route_id: string;
  bus_id: string;
  departure_time_utc: TimestampColumn;
  estimated_arrival_time_utc: TimestampColumn;
  base_fare_etb: NumericColumn;
  status: Generated<TripStatus>;
  cancellation_reason: string | null;
  created_at_utc: TimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface StaffTripAssignmentsTable {
  id: Generated<string>;
  trip_id: string;
  staff_user_id: string;
  operator_id: string;
  assigned_by_manager_id: string;
  assigned_at_utc: TimestampColumn;
  is_active: Generated<boolean>;
}

export interface SeatHoldsTable {
  id: Generated<string>;
  passenger_id: string;
  trip_id: string;
  seat_count: number;
  seat_labels: Generated<string[]>;
  status: Generated<SeatHoldStatus>;
  expires_at_utc: TimestampColumn;
  released_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
}

export interface TripSeatInventoryTable {
  id: Generated<string>;
  trip_id: string;
  seat_template_id: string | null;
  seat_label: string;
  status: Generated<SeatStatus>;
  seat_hold_id: string | null;
  hold_expires_at_utc: NullableTimestampColumn;
  version: Generated<number>;
  updated_at_utc: TimestampColumn;
}

export interface BookingsTable {
  id: Generated<string>;
  booking_reference: string;
  passenger_id: string;
  trip_id: string;
  operator_id: string;
  seat_hold_id: string | null;
  seat_count: number;
  unit_fare_etb: NumericColumn;
  total_amount_etb: NumericColumn;
  status: Generated<BookingStatus>;
  cancellation_reason: string | null;
  created_at_utc: TimestampColumn;
  confirmed_at_utc: NullableTimestampColumn;
  cancelled_at_utc: NullableTimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface BookingPassengersTable {
  id: Generated<string>;
  booking_id: string;
  trip_id: string;
  operator_id: string;
  trip_seat_id: string;
  seat_label: string;
  traveler_full_name: string;
  traveler_phone: string;
  id_reference: string | null;
  is_active_allocation: Generated<boolean>;
  created_at_utc: TimestampColumn;
}

export interface PaymentTransactionsTable {
  id: Generated<string>;
  booking_id: string;
  trip_id: string;
  operator_id: string;
  merchant_tx_ref: string;
  gateway_tx_id: string | null;
  provider: Generated<string>;
  amount_etb: NumericColumn;
  currency: Generated<string>;
  status: Generated<PaymentStatus>;
  checkout_url: string | null;
  failure_reason: string | null;
  initiated_at_utc: TimestampColumn;
  verified_at_utc: NullableTimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface RefundTransactionsTable {
  id: Generated<string>;
  payment_id: string;
  booking_id: string;
  operator_id: string;
  amount_etb: NumericColumn;
  refund_percent: number;
  reason: string;
  status: Generated<RefundStatus>;
  gateway_refund_ref: string | null;
  admin_note: string | null;
  processed_by_admin_id: string | null;
  created_at_utc: TimestampColumn;
  completed_at_utc: NullableTimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface ElectronicTicketsTable {
  id: Generated<string>;
  ticket_code: string;
  booking_id: string;
  booking_passenger_id: string;
  trip_id: string;
  operator_id: string;
  seat_label: string;
  traveler_name: string;
  qr_payload: string;
  qr_signature: string;
  status: Generated<TicketStatus>;
  issued_at_utc: TimestampColumn;
  used_at_utc: NullableTimestampColumn;
  updated_at_utc: TimestampColumn;
}

export interface OfflineSyncPackagesTable {
  id: Generated<string>;
  trip_id: string;
  operator_id: string;
  staff_user_id: string;
  ticket_count: number;
  manifest_checksum: string;
  generated_at_utc: TimestampColumn;
  purge_after_utc: TimestampColumn;
}

export interface OfflineVerificationRecordsTable {
  log_uuid: string;
  ticket_id: string | null;
  raw_ticket_code: string;
  trip_id: string;
  operator_id: string;
  staff_user_id: string;
  device_id: string;
  local_outcome: string;
  scanned_at_utc: TimestampColumn;
  sync_status: Generated<OfflineSyncStatus>;
  synced_at_utc: NullableTimestampColumn;
}

export interface TicketVerificationLogsTable {
  id: Generated<string>;
  ticket_id: string | null;
  raw_ticket_code: string;
  trip_id: string;
  operator_id: string;
  verifier_user_id: string;
  mode: VerificationMode;
  outcome: string;
  device_id: string | null;
  offline_log_uuid: string | null;
  scanned_at_utc: TimestampColumn;
  synced_at_utc: NullableTimestampColumn;
}

export interface SyncConflictRecordsTable {
  id: Generated<string>;
  operator_id: string;
  ticket_id: string;
  offline_log_uuid: string;
  primary_verification_log_id: string | null;
  conflict_type: ConflictType;
  conflicting_device_id: string;
  conflicting_staff_id: string;
  conflicting_scanned_at_utc: TimestampColumn;
  is_resolved: Generated<boolean>;
  resolution_outcome: string | null;
  resolution_note: string | null;
  resolved_by_manager_id: string | null;
  resolved_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
}

export interface NotificationRecordsTable {
  id: Generated<string>;
  user_id: string;
  booking_id: string | null;
  channel: NotificationChannel;
  language: Generated<LanguageCode>;
  event_type: string;
  title: string;
  body: string;
  delivery_status: Generated<NotificationStatus>;
  retry_count: Generated<number>;
  next_attempt_at_utc: Generated<Date>;
  last_error: string | null;
  read_at_utc: NullableTimestampColumn;
  created_at_utc: TimestampColumn;
  sent_at_utc: NullableTimestampColumn;
}

export interface IdempotencyKeysTable {
  id: Generated<string>;
  actor_id: string;
  idempotency_key: string;
  request_method: string;
  request_path: string;
  request_hash: string;
  response_status: number;
  response_body: Record<string, unknown>;
  created_at_utc: TimestampColumn;
  expires_at_utc: TimestampColumn;
}

export interface PlatformPolicyConfigsTable {
  id: Generated<string>;
  seat_hold_minutes: Generated<number>;
  max_passengers_per_booking: Generated<number>;
  booking_cutoff_minutes: Generated<number>;
  cancellation_deadline_hours: Generated<number>;
  full_refund_hours: Generated<number>;
  partial_refund_percent: Generated<number>;
  is_active: Generated<boolean>;
  updated_by_admin_id: string;
  updated_at_utc: TimestampColumn;
}

export interface AuditLogsTable {
  id: Generated<string>;
  actor_id: string | null;
  actor_role: UserRole | null;
  operator_id: string | null;
  action_type: string;
  target_entity_type: string;
  target_entity_id: string | null;
  ip_address: string | null;
  change_metadata: Generated<Record<string, unknown>>;
  created_at_utc: TimestampColumn;
}

export interface Database {
  operators: OperatorsTable;
  users: UsersTable;
  passenger_profiles: PassengerProfilesTable;
  refresh_tokens: RefreshTokensTable;
  verification_tokens: VerificationTokensTable;
  locations: LocationsTable;
  direct_routes: DirectRoutesTable;
  buses: BusesTable;
  bus_seat_templates: BusSeatTemplatesTable;
  trips: TripsTable;
  staff_trip_assignments: StaffTripAssignmentsTable;
  seat_holds: SeatHoldsTable;
  trip_seat_inventory: TripSeatInventoryTable;
  bookings: BookingsTable;
  booking_passengers: BookingPassengersTable;
  payment_transactions: PaymentTransactionsTable;
  refund_transactions: RefundTransactionsTable;
  electronic_tickets: ElectronicTicketsTable;
  offline_sync_packages: OfflineSyncPackagesTable;
  offline_verification_records: OfflineVerificationRecordsTable;
  ticket_verification_logs: TicketVerificationLogsTable;
  sync_conflict_records: SyncConflictRecordsTable;
  notification_records: NotificationRecordsTable;
  idempotency_keys: IdempotencyKeysTable;
  platform_policy_configs: PlatformPolicyConfigsTable;
  audit_logs: AuditLogsTable;
}
