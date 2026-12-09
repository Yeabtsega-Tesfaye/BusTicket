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

export type BusClass = 'STANDARD' | 'VIP' | 'EXECUTIVE';
export type BusStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
export type SeatCellType = 'SEAT' | 'AISLE' | 'DRIVER' | 'DOOR' | 'EMPTY';
export type SeatPositionType = 'WINDOW' | 'AISLE' | 'MIDDLE';
export type TripStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'DEPARTED'
  | 'COMPLETED'
  | 'CANCELLED';
export type TicketStatus = 'ACTIVE' | 'USED' | 'CANCELLED' | 'EXPIRED';
export type PaymentStatus =
  | 'PENDING'
  | 'SUCCESSFUL'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED';
export type RefundStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export type VerifyTicketOutcome =
  | 'VALID'
  | 'ALREADY_USED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'WRONG_TRIP'
  | 'WRONG_OPERATOR'
  | 'INVALID_SIGNATURE'
  | 'NOT_FOUND';

export type OfflineLocalOutcome =
  | 'VALID_OFFLINE'
  | 'ALREADY_SCANNED_LOCALLY'
  | 'CANCELLED_AT_SYNC'
  | 'WRONG_TRIP'
  | 'INVALID_SIGNATURE'
  | 'UNSYNCHRONIZED_TICKET';

export type OfflineBatchSyncItemStatus =
  | 'SYNCED'
  | 'DUPLICATE_CONFLICT'
  | 'CANCELLED_CONFLICT'
  | 'REJECTED'
  | 'RESOLVED';

export type ConflictResolutionOutcome =
  | 'ACCEPTED_OPERATIONAL_ERROR'
  | 'FLAGGED_UNAUTHORIZED_BOARDING'
  | 'CONFIRMED_CANCELLED_BOARDING';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiErrorBody {
  success: false;
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
  };
  meta?: {
    timestampUtc: string;
    path: string;
    requestId: string;
  };
}

export interface AuthUserSummary {
  id: string;
  fullName: string;
  role: UserRole;
  operatorId: string | null;
  preferredLanguage: 'en' | 'am';
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUserSummary;
}

export interface OperatorProfile {
  id: string;
  legalName: string;
  licenseNumber: string;
  contactEmail: string;
  contactPhone: string;
  headquartersAddress: string | null;
  status: OperatorStatus;
  rejectionReason: string | null;
  createdAtUtc: string;
}

export interface StaffAccount {
  id: string;
  operatorId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface BusItem {
  id: string;
  operatorId: string;
  plateNumber: string;
  model: string;
  busClass: BusClass | string;
  seatCapacity: number;
  status: BusStatus;
  seatLayoutConfigured: boolean;
}

export interface SeatLayoutCell {
  rowNumber: number;
  columnNumber: number;
  cellType: SeatCellType;
  seatLabel: string | null;
  positionType: SeatPositionType | null;
}

export interface SeatLayoutData {
  rows: number;
  columns: number;
  cells: SeatLayoutCell[];
}

export interface LocationItem {
  id: string;
  nameEn: string;
  nameAm: string;
  region: string;
  terminalNameEn: string;
  terminalNameAm: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface DirectRouteItem {
  id: string;
  operatorId: string;
  origin: LocationItem;
  destination: LocationItem;
  estimatedDurationMinutes: number;
  distanceKm: number | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface TripSummary {
  id: string;
  operator: { id: string; legalName: string };
  origin: LocationItem;
  destination: LocationItem;
  bus: {
    id: string;
    plateNumber: string;
    model: string;
    busClass: string;
    totalCapacity: number;
  };
  departureTimeUtc: string;
  departureTimeEat: string;
  estimatedArrivalTimeUtc: string;
  baseFareEtb: number;
  status: TripStatus;
  totalSeats: number;
  availableSeats: number;
}

export interface TripStaffAssignmentDetail {
  id: string;
  tripId: string;
  staffId: string;
  operatorId: string;
  staffFullName: string;
  staffEmail: string | null;
  staffPhone: string | null;
  assignedAtUtc: string;
}

export interface TripManifestResponse {
  tripId: string;
  status: TripStatus;
  departureTimeUtc: string;
  departureTimeEat: string;
  route: { origin: LocationItem; destination: LocationItem };
  bus: { id: string; plateNumber: string; model: string; busClass: string };
  passengers: Array<{
    bookingId: string;
    bookingReference: string;
    bookingStatus: string;
    contactName: string;
    contactPhone: string | null;
    passengerName: string;
    passengerPhone: string;
    seatLabel: string;
    ticketId: string | null;
    ticketCode: string | null;
    ticketStatus: TicketStatus | null;
  }>;
  summary: {
    totalSeats: number;
    confirmedPassengers: number;
    usedTickets: number;
    pendingTickets: number;
  };
}

export interface VerifyTicketResponse {
  valid: boolean;
  code: VerifyTicketOutcome;
  ticketId: string | null;
  travelerName: string | null;
  seatLabel: string | null;
  verifiedAtUtc: string | null;
  originalUsedAtUtc: string | null;
}

export interface OfflineTripPackageTicket {
  ticketId: string;
  travelerName: string;
  seatLabel: string;
  status: TicketStatus;
}

export interface OfflineTripPackage {
  tripId: string;
  operatorId: string;
  originEn: string;
  destinationEn: string;
  departureTimeUtc: string;
  syncedAtUtc: string;
  purgeAfterUtc: string;
  publicKeyEd25519: string;
  tickets: OfflineTripPackageTicket[];
}

export interface OfflineSyncResultItem {
  clientLogUuid: string;
  syncStatus: OfflineBatchSyncItemStatus;
  conflictId: string | null;
}

export interface OfflineSyncBatchResponse {
  processedCount: number;
  conflictCount: number;
  results: OfflineSyncResultItem[];
}

export interface SyncConflictRecord {
  id: string;
  conflictType: 'DUPLICATE_CONFLICT' | 'CANCELLED_CONFLICT';
  status: 'OPEN' | 'RESOLVED';
  tripId: string;
  ticketId: string;
  travelerName: string;
  seatLabel: string;
  primaryScan: Record<string, unknown> | null;
  conflictingScan: Record<string, unknown>;
  resolutionOutcome: string | null;
  resolutionNote: string | null;
  resolvedAtUtc: string | null;
}

export interface FinancialReportSummary {
  fromDate: string;
  toDate: string;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  averageOccupancyPercent: number;
  grossRevenueEtb: number;
  completedRefundsEtb: number;
  netRevenueEtb: number;
}

export interface AdminDashboardOverview {
  pendingOperatorApprovals: number;
  activeOperators: number;
  todayPublishedTrips: number;
  reconciliationRequiredCount: number;
  openSyncConflictsCount: number;
}

export interface AdminPassengerProfile {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  preferredLanguage: 'en' | 'am';
  status: UserStatus;
  pushEnabled: boolean;
  emailNotificationsEnabled: boolean;
}

export interface RefundRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  refundAmountEtb: number;
  refundPercentage: number;
  reason: string;
  status: RefundStatus;
  providerReference: string | null;
  createdAtUtc: string;
  completedAtUtc: string | null;
}

export interface AdminTransactionRecord {
  paymentId: string;
  txRef: string;
  bookingId: string;
  operatorId: string;
  paymentStatus: PaymentStatus;
  bookingStatus: string;
  amountEtb: number;
  currency: 'ETB';
  verifiedAtUtc: string | null;
  createdAtUtc: string;
  refunds: RefundRecord[];
}

export interface PlatformPolicies {
  seatHoldDurationMinutes: number;
  maxPassengersPerBooking: number;
  bookingCutoffMinutes: number;
  cancellationDeadlineHours: number;
  fullRefundHours: number;
  partialRefundPercent: number;
}

export interface AdminUserAccount {
  id: string;
  operatorId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorRole: UserRole | null;
  operatorId: string | null;
  actionType: string;
  targetEntityType: string;
  targetEntityId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  timestampUtc: string;
}
