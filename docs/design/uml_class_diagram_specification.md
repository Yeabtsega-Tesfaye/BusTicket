# BusTicket Ethiopia — UML Class Diagram Specification

**Document ID:** BTE-CD-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`), BTE-UCM-1.0 (`UC-01`–`UC-42`), and BTE-ADD-1.0 (`AD-01`–`AD-10`).  
**Companion Document:** `uml_state_machine_diagrams_specification.md` (`BTE-SM-1.0`)

---

## 1. Domain Class Inventory & Object-Oriented Design Rationale

The static domain model consolidates the system into **26 domain classes** and **16 domain enumerations** organized across six cohesive packages.

| Package | Class Name | Stereotype / Kind | Primary Role in Domain |
|---|---|---|---|
| **1. Auth & Users** | `User` | Abstract Class | Shared identity, credentials, authentication state, and bilingual preference. |
| **1. Auth & Users** | `Passenger` | Concrete Subclass | Registered mobile traveler who searches trips, holds seats, books, and cancels. |
| **1. Auth & Users** | `OperatorUser` | Concrete Subclass | Tenant-bound company user (`OPERATOR_MANAGER` or `OPERATOR_STAFF`). |
| **1. Auth & Users** | `SystemAdministrator` | Concrete Subclass | Platform-level governance actor (approvals, locations, policies, audits). |
| **1. Auth & Users** | `RefreshToken` | Concrete Class | Server-tracked, revocable refresh session token for stateless JWT rotation. |
| **1. Auth & Users** | `Operator` | Concrete Class | Independent Ethiopian bus company acting as the multi-tenant isolation boundary. |
| **2. Transportation** | `Location` | Concrete Class | Centrally standardized bilingual (`en`/`am`) Ethiopian city/terminal. |
| **2. Transportation** | `DirectRoute` | Concrete Class | Operator-owned point-to-point route linking two distinct locations. |
| **2. Transportation** | `Bus` | Concrete Class | Operator-owned vehicle with unique registration plate and seat capacity. |
| **2. Transportation** | `BusSeatTemplate` | Concrete Class | Immutable-while-booked grid cell defining a seat label and coordinates on a `Bus`. |
| **2. Transportation** | `Trip` | Concrete Class | Scheduled departure of one `Bus` along one `DirectRoute` at a flat `ETB` fare. |
| **2. Transportation** | `TripSeatInventory` | Concrete Class | Trip-specific live seat state (`AVAILABLE`, `HELD`, `BOOKED`) for concurrency locking. |
| **2. Transportation** | `StaffTripAssignment` | Association Class | Authorizes specific `OperatorUser` (staff) accounts to verify tickets on a `Trip`. |
| **3. Booking** | `SeatHold` | Concrete Class | Atomic $10$-minute reservation lock grouping $1$–$5$ `TripSeatInventory` slots. |
| **3. Booking** | `Booking` | Concrete Class | Parent multi-passenger reservation record with independent lifecycle status. |
| **3. Booking** | `BookingPassenger` | Concrete Class | 1-to-1 assignment of an individual traveler's details to a specific held/booked seat. |
| **4. Payment** | `PaymentTransaction` | Concrete Class | Independent Chapa payment lifecycle record linked to one `Booking`. |
| **4. Payment** | `RefundTransaction` | Concrete Class | Tiered or full refund record linked to an originating `PaymentTransaction`. |
| **5. Ticketing** | `ElectronicTicket` | Concrete Class | Individual digital ticket with unique ID and Ed25519-signed QR payload. |
| **5. Ticketing** | `TicketVerificationLog` | Concrete Class | Central immutable record of every online or synced offline boarding scan. |
| **5. Ticketing** | `OfflineSyncPackage` | Value Object | Minimized trip manifest + public verification key downloaded to staff IndexedDB. |
| **5. Ticketing** | `OfflineVerificationRecord` | Concrete Class | Client-originated offline scan record with `logUuid` and sync state machine. |
| **5. Ticketing** | `SyncConflictRecord` | Concrete Class | Preserved cross-device duplicate or post-sync cancellation conflict for manager review. |
| **6. Admin & Comms** | `NotificationRecord` | Concrete Class | Decoupled asynchronous bilingual notification (FCM / Email) with retry tracking. |
| **6. Admin & Comms** | `PlatformPolicyConfig` | Concrete Class | Admin-configurable platform parameters (hold duration, max seats, cutoffs). |
| **6. Admin & Comms** | `AuditLog` | Concrete Class | Append-only, immutable security, governance, and financial audit trail. |

### Justification of Inheritance, Composition, and Associations
* **Targeted Generalization (Avoiding Deep Inheritance):** `User` is specialized into exactly three subclasses (`Passenger`, `OperatorUser`, `SystemAdministrator`) because each carries distinct invariants—`OperatorUser` requires a mandatory `operatorId` tenant binding (`BR-005`, `BR-007`), `Passenger` owns `Booking` and `SeatHold` lifecycles, and `SystemAdministrator` governs platform-wide entities without tenant scope (`BR-006`). `OperatorManager` and `OperatorStaff` are **not** split into separate subclasses; instead, `OperatorUser` uses `UserRole` (`OPERATOR_MANAGER` vs. `OPERATOR_STAFF`) because both share identical tenant-isolation attributes and both may verify tickets (`BR-056`). This maps cleanly to a single `users` table in PostgreSQL with a role discriminator.
* **Enum over Entity for `Role`:** Because v1.0 defines exactly four fixed platform roles (`BR-003`), `UserRole` is modeled as an enumeration rather than a dynamic `Role`–`Permission` join hierarchy, avoiding unnecessary complexity.
* **Composition (`*--`) for Lifecycle Ownership:** `Bus` composes `BusSeatTemplate`, `Trip` composes `TripSeatInventory`, and `Booking` composes `BookingPassenger`. None of these child entities can exist meaningfully outside their parent aggregate.
* **Aggregation (`o--`) for Fleet & Tenant Membership:** `Operator` aggregates `Bus`, `DirectRoute`, and `OperatorUser`—if an operator is suspended, historical buses, routes, and trips are preserved rather than cascade-deleted (`BR-008`, `BR-040`).
* **Association & Dependency (`-->`, `..>`):** `Booking` associates with `PaymentTransaction` (`1` to `0..*`) to support payment retries (`FR-056`) and strictly decoupled lifecycles (`BR-039`). `OfflineSyncPackage` depends on `Trip` and `ElectronicTicket` only during manifest export, keeping the core domain independent of browser PWA storage.

---

## 2. Complete UML Class Diagram (PlantUML)

```plantuml
@startuml BTE_Domain_Class_Diagram
skinparam classAttributeIconSize 0
skinparam shadowing false
skinparam linetype ortho
skinparam packageStyle rectangle
skinparam ClassBackgroundColor #F8FAFC
skinparam ClassBorderColor #334155
skinparam ArrowColor #334155

title BusTicket Ethiopia — Comprehensive UML Domain Class Diagram

' ============================================================================
' ENUMERATIONS
' ============================================================================
package "Domain Enumerations" <<Frame>> {
  enum UserRole {
    PASSENGER
    OPERATOR_MANAGER
    OPERATOR_STAFF
    SYSTEM_ADMIN
  }

  enum UserStatus {
    PENDING_VERIFICATION
    ACTIVE
    SUSPENDED
    DEACTIVATED
  }

  enum OperatorStatus {
    PENDING_APPROVAL
    APPROVED
    REJECTED
    SUSPENDED
  }

  enum LanguageCode {
    EN
    AM
  }

  enum BusStatus {
    ACTIVE
    MAINTENANCE
    INACTIVE
  }

  enum SeatCellType {
    SEAT
    AISLE
    DRIVER
    DOOR
    EMPTY
  }

  enum TripStatus {
    DRAFT
    PUBLISHED
    DEPARTED
    COMPLETED
    CANCELLED
  }

  enum SeatStatus {
    AVAILABLE
    HELD
    BOOKED
  }

  enum BookingStatus {
    PENDING_PAYMENT
    CONFIRMED
    EXPIRED
    CANCELLED
    COMPLETED
  }

  enum PaymentStatus {
    PENDING
    SUCCESSFUL
    FAILED
    RECONCILIATION_REQUIRED
    PARTIALLY_REFUNDED
    REFUNDED
  }

  enum RefundStatus {
    PENDING
    COMPLETED
    FAILED
  }

  enum TicketStatus {
    ACTIVE
    USED
    CANCELLED
    EXPIRED
  }

  enum VerificationMode {
    ONLINE
    OFFLINE_SYNC
  }

  enum OfflineSyncStatus {
    PENDING_SYNC
    SYNCED
    DUPLICATE_CONFLICT
    CANCELLED_CONFLICT
    RESOLVED
  }

  enum ConflictType {
    DUPLICATE_CONFLICT
    CANCELLED_CONFLICT
  }

  enum NotificationChannel {
    FCM_PUSH
    EMAIL
  }
}

' ============================================================================
' 1. AUTHENTICATION AND USERS
' ============================================================================
package "1. Authentication & Users" {
  abstract class User {
    - id : UUID
    - fullName : String
    - email : String
    - phoneNumber : String
    - passwordHash : String
    - role : UserRole
    - status : UserStatus
    - preferredLanguage : LanguageCode
    - createdAtUtc : DateTime
    - updatedAtUtc : DateTime
    + authenticate(password : String) : Boolean
    + changePassword(current : String, next : String) : void
    + updateLanguage(lang : LanguageCode) : void
    + isActive() : Boolean
  }

  class Passenger {
    - fcmDeviceToken : String
    - emailVerified : Boolean
    - notifyViaPush : Boolean
    - notifyViaEmail : Boolean
    + updateProfile(name : String, phone : String) : void
    + getBookingHistory(status : BookingStatus) : List<Booking>
  }

  class OperatorUser {
    - operatorId : UUID
    - employeeCode : String
    + isManager() : Boolean
    + canVerifyTrip(tripId : UUID) : Boolean
  }

  class SystemAdministrator {
    + approveOperator(operator : Operator) : void
    + rejectOperator(operator : Operator, reason : String) : void
    + suspendOperator(operator : Operator, reason : String) : void
    + updatePolicy(config : PlatformPolicyConfig) : void
  }

  class RefreshToken {
    - id : UUID
    - userId : UUID
    - tokenHash : String
    - expiresAtUtc : DateTime
    - revokedAtUtc : DateTime
    - createdAtUtc : DateTime
    + revoke() : void
    + isValid() : Boolean
  }

  class Operator {
    - id : UUID
    - legalName : String
    - licenseNumber : String
    - contactEmail : String
    - contactPhone : String
    - status : OperatorStatus
    - rejectionReason : String
    - approvedAtUtc : DateTime
    - createdAtUtc : DateTime
    + canPublishTrips() : Boolean
    + approve(adminId : UUID) : void
    + suspend(reason : String) : void
  }

  User <|-- Passenger
  User <|-- OperatorUser
  User <|-- SystemAdministrator
  User "1" *-- "0..*" RefreshToken : owns >
  Operator "1" o-- "1..*" OperatorUser : employs >
}

' ============================================================================
' 2. TRANSPORTATION
' ============================================================================
package "2. Transportation" {
  class Location {
    - id : UUID
    - nameEn : String
    - nameAm : String
    - region : String
    - terminalName : String
    - isActive : Boolean
    + getLocalizedName(lang : LanguageCode) : String
    + deactivate() : void
  }

  class DirectRoute {
    - id : UUID
    - operatorId : UUID
    - originLocationId : UUID
    - destinationLocationId : UUID
    - estimatedDurationMin : Integer
    - distanceKm : Decimal
    - isActive : Boolean
    + validateDistinctLocations() : Boolean
    + deactivate() : void
  }

  class Bus {
    - id : UUID
    - operatorId : UUID
    - plateNumber : String
    - model : String
    - busClass : String
    - totalCapacity : Integer
    - status : BusStatus
    + hasActiveBookedTrips() : Boolean
    + canModifySeatLayout() : Boolean
    + updateStatus(newStatus : BusStatus) : void
  }

  class BusSeatTemplate {
    - id : UUID
    - busId : UUID
    - seatLabel : String
    - rowNumber : Integer
    - colNumber : Integer
    - cellType : SeatCellType
    - isWindow : Boolean
    + isBookable() : Boolean
  }

  class Trip {
    - id : UUID
    - operatorId : UUID
    - routeId : UUID
    - busId : UUID
    - departureTimeUtc : DateTime
    - estimatedArrivalTimeUtc : DateTime
    - baseFareEtb : Decimal
    - status : TripStatus
    - cancellationReason : String
    + publish() : void
    + isBookable(nowUtc : DateTime) : Boolean
    + reschedule(dep : DateTime, arr : DateTime, bus : Bus) : void
    + cancel(reason : String) : void
    + complete() : void
  }

  class TripSeatInventory {
    - id : UUID
    - tripId : UUID
    - seatTemplateId : UUID
    - seatLabel : String
    - status : SeatStatus
    - seatHoldId : UUID
    - holdExpiresAtUtc : DateTime
    - version : Integer
    + hold(holdId : UUID, expiresAt : DateTime) : void
    + book() : void
    + release() : void
    + isExpired(nowUtc : DateTime) : Boolean
  }

  class StaffTripAssignment {
    - id : UUID
    - tripId : UUID
    - staffUserId : UUID
    - assignedByManagerId : UUID
    - assignedAtUtc : DateTime
    - isActive : Boolean
    + revoke() : void
  }

  Operator "1" o-- "0..*" Bus : owns >
  Operator "1" o-- "0..*" DirectRoute : operates >
  Operator "1" o-- "0..*" Trip : manages >
  DirectRoute "0..*" --> "1" Location : origin >
  DirectRoute "0..*" --> "1" Location : destination >
  Bus "1" *-- "1..*" BusSeatTemplate : defines layout >
  Trip "0..*" --> "1" DirectRoute : follows >
  Trip "0..*" --> "1" Bus : assigned >
  Trip "1" *-- "1..*" TripSeatInventory : owns inventory >
  TripSeatInventory "0..*" --> "1" BusSeatTemplate : mirrors >
  Trip "1" *-- "0..*" StaffTripAssignment : authorizes >
  OperatorUser "1" -- "0..*" StaffTripAssignment : assigned to >
}

' ============================================================================
' 3. BOOKING
' ============================================================================
package "3. Booking" {
  class SeatHold {
    - id : UUID
    - passengerId : UUID
    - tripId : UUID
    - seatCount : Integer
    - expiresAtUtc : DateTime
    - releasedAtUtc : DateTime
    - isActive : Boolean
    + isExpired(nowUtc : DateTime) : Boolean
    + release() : void
  }

  class Booking {
    - id : UUID
    - bookingReference : String
    - passengerId : UUID
    - tripId : UUID
    - operatorId : UUID
    - seatHoldId : UUID
    - seatCount : Integer
    - unitFareEtb : Decimal
    - totalAmountEtb : Decimal
    - status : BookingStatus
    - createdAtUtc : DateTime
    - confirmedAtUtc : DateTime
    - cancelledAtUtc : DateTime
    + calculateTotalAmount() : Decimal
    + confirm() : void
    + expire() : void
    + cancel(reason : String) : void
    + isEligibleForPassengerCancel(nowUtc : DateTime) : Boolean
  }

  class BookingPassenger {
    - id : UUID
    - bookingId : UUID
    - tripSeatId : UUID
    - seatLabel : String
    - travelerFullName : String
    - travelerPhone : String
    - idReference : String
    + validateTravelerDetails() : Boolean
  }

  Passenger "1" -- "0..*" SeatHold : creates >
  Trip "1" -- "0..*" SeatHold : locks seats on >
  SeatHold "1" -- "1..5" TripSeatInventory : locks >
  Passenger "1" -- "0..*" Booking : owns >
  Trip "1" -- "0..*" Booking : booked for >
  Booking "0..1" --> "0..1" SeatHold : originates from >
  Booking "1" *-- "1..5" BookingPassenger : contains >
  BookingPassenger "1" --> "1" TripSeatInventory : assigned seat >
}

' ============================================================================
' 4. PAYMENT
' ============================================================================
package "4. Payment" {
  class PaymentTransaction {
    - id : UUID
    - bookingId : UUID
    - merchantTxRef : String
    - gatewayTxId : String
    - amountEtb : Decimal
    - currency : String
    - status : PaymentStatus
    - checkoutUrl : String
    - initiatedAtUtc : DateTime
    - verifiedAtUtc : DateTime
    + markSuccessful(gatewayId : String) : void
    + markFailed(reason : String) : void
    + flagReconciliationRequired() : void
    + applyRefundStatus(totalRefunded : Decimal) : void
  }

  class RefundTransaction {
    - id : UUID
    - paymentId : UUID
    - bookingId : UUID
    - amountEtb : Decimal
    - refundPercent : Integer
    - reason : String
    - status : RefundStatus
    - gatewayRefundRef : String
    - processedByAdminId : UUID
    - createdAtUtc : DateTime
    - completedAtUtc : DateTime
    + markCompleted(ref : String) : void
    + markFailed(reason : String) : void
  }

  Booking "1" -- "0..*" PaymentTransaction : paid via >
  PaymentTransaction "1" -- "0..*" RefundTransaction : refunded by >
  Booking "1" -- "0..*" RefundTransaction : refund for >
}

' ============================================================================
' 5. TICKETING & VERIFICATION
' ============================================================================
package "5. Ticketing & Verification" {
  class ElectronicTicket {
    - id : UUID
    - ticketCode : String
    - bookingId : UUID
    - bookingPassengerId : UUID
    - tripId : UUID
    - operatorId : UUID
    - seatLabel : String
    - travelerName : String
    - qrPayload : String
    - qrSignature : String
    - status : TicketStatus
    - issuedAtUtc : DateTime
    - usedAtUtc : DateTime
    + markUsed(timestampUtc : DateTime) : void
    + cancel() : void
    + expire() : void
    + verifySignature(publicKeyPem : String) : Boolean
  }

  class TicketVerificationLog {
    - id : UUID
    - ticketId : UUID
    - tripId : UUID
    - operatorId : UUID
    - verifierUserId : UUID
    - mode : VerificationMode
    - outcome : String
    - deviceId : String
    - scannedAtUtc : DateTime
    - syncedAtUtc : DateTime
  }

  class OfflineSyncPackage <<ValueObject>> {
    - packageId : UUID
    - tripId : UUID
    - operatorId : UUID
    - staffUserId : UUID
    - publicKeyPem : String
    - generatedAtUtc : DateTime
    - purgeAfterUtc : DateTime
    + exportMinimizedManifest() : JSON
  }

  class OfflineVerificationRecord {
    - logUuid : UUID
    - ticketId : UUID
    - tripId : UUID
    - staffUserId : UUID
    - deviceId : String
    - outcome : String
    - scannedAtUtc : DateTime
    - syncStatus : OfflineSyncStatus
    - syncedAtUtc : DateTime
    + markSynced(serverTs : DateTime) : void
    + flagConflict(type : ConflictType) : void
  }

  class SyncConflictRecord {
    - id : UUID
    - operatorId : UUID
    - ticketId : UUID
    - offlineLogUuid : UUID
    - primaryVerificationLogId : UUID
    - conflictType : ConflictType
    - conflictingDeviceId : String
    - conflictingStaffId : UUID
    - conflictingScannedAtUtc : DateTime
    - isResolved : Boolean
    - resolutionOutcome : String
    - resolutionNote : String
    - resolvedByManagerId : UUID
    - resolvedAtUtc : DateTime
    + resolve(managerId : UUID, outcome : String, note : String) : void
  }

  BookingPassenger "1" -- "0..1" ElectronicTicket : receives >
  Booking "1" -- "0..5" ElectronicTicket : issues >
  Trip "1" -- "0..*" ElectronicTicket : valid for >
  ElectronicTicket "1" -- "0..*" TicketVerificationLog : audited by >
  OperatorUser "1" -- "0..*" TicketVerificationLog : verified by >
  OfflineSyncPackage ..> Trip : snapshots >
  OfflineSyncPackage ..> ElectronicTicket : exports minimal fields >
  OfflineVerificationRecord "0..*" --> "1" ElectronicTicket : scans >
  OfflineVerificationRecord "0..1" -- "0..1" SyncConflictRecord : triggers >
  SyncConflictRecord "0..*" --> "1" Operator : scoped to >
}

' ============================================================================
' 6. NOTIFICATION & ADMINISTRATION
' ============================================================================
package "6. Notification & Administration" {
  class NotificationRecord {
    - id : UUID
    - userId : UUID
    - bookingId : UUID
    - channel : NotificationChannel
    - language : LanguageCode
    - eventType : String
    - title : String
    - body : String
    - deliveryStatus : String
    - retryCount : Integer
    - sentAtUtc : DateTime
    + markSent() : void
    + recordRetryFailure() : void
  }

  class PlatformPolicyConfig {
    - id : UUID
    - seatHoldMinutes : Integer
    - maxPassengersPerBooking : Integer
    - bookingCutoffMinutes : Integer
    - cancellationDeadlineHours : Integer
    - fullRefundHours : Integer
    - partialRefundPercent : Integer
    - updatedByAdminId : UUID
    - updatedAtUtc : DateTime
    + validatePolicyBounds() : Boolean
  }

  class AuditLog {
    - id : UUID
    - actorId : UUID
    - actorRole : UserRole
    - operatorId : UUID
    - actionType : String
    - targetEntityType : String
    - targetEntityId : UUID
    - ipAddress : String
    - changeMetadataJson : JSON
    - createdAtUtc : DateTime
  }

  User "1" -- "0..*" NotificationRecord : receives >
  SystemAdministrator "1" ..> "1" PlatformPolicyConfig : configures >
  User "0..1" -- "0..*" AuditLog : performs >
}
@enduml
```

---

## 3. Detailed Class Descriptions

### Package 1: Authentication & Users
* **`User` (Abstract):** Encapsulates platform-wide identity (`id`, `email`, `phoneNumber`, `passwordHash`, `role`, `status`, `preferredLanguage`). Enforces global uniqueness of email/phone (`BR-001`) and Argon2id/bcrypt password verification (`NFR-001`).
* **`Passenger`:** Extends `User`. Stores mobile push token (`fcmDeviceToken`) and notification channel preferences. Owns temporary `SeatHold` locks and `Booking` records (`BR-034`).
* **`OperatorUser`:** Extends `User`. Bound strictly to a single `Operator` via non-null `operatorId` (`BR-005`, `BR-007`). Distinguished by `UserRole` (`OPERATOR_MANAGER` vs. `OPERATOR_STAFF`).
* **`SystemAdministrator`:** Extends `User`. Executes platform-wide governance (operator onboarding, standardized bilingual locations, policy configuration, reconciliation oversight) while excluded from operational ticket boarding scans (`BR-006`).
* **`RefreshToken`:** Stores hashed, revocable refresh tokens to support stateless JWT access tokens ($\le 15$ min) and immediate logout/staff-deactivation revocation (`FR-002`, `FR-003`, `FR-018`).
* **`Operator`:** Represents an independent Ethiopian bus company (`PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `SUSPENDED`). Acts as the logical tenant boundary for all operator resources (`BR-004`, `BR-005`, `BR-008`).

### Package 2: Transportation
* **`Location`:** Centrally managed Ethiopian city/terminal storing both `nameEn` and `nameAm` (`FR-023`, `FR-107`, `BR-009`). Soft-deactivated (`isActive = false`) to preserve historical trip integrity (`FR-024`).
* **`DirectRoute`:** Point-to-point route owned by an `Operator` linking one `originLocation` to one distinct `destinationLocation` with zero intermediate stops (`BR-013`, `BR-014`, `BR-015`).
* **`Bus`:** Operator-owned vehicle with globally unique `plateNumber`, `busClass`, `totalCapacity`, and operational `status` (`ACTIVE`, `MAINTENANCE`, `INACTIVE`). Blocks deactivation if referenced by future booked trips (`BR-010`, `BR-016`).
* **`BusSeatTemplate`:** Composed by `Bus`. Defines grid coordinates (`rowNumber`, `colNumber`), `cellType` (`SEAT`, `AISLE`, `DRIVER`, etc.), and unique `seatLabel` within the bus (`BR-011`). Immutable while the bus has active holds/bookings (`BR-012`).
* **`Trip`:** Scheduled departure linking one `Operator`, one `DirectRoute`, and one `Bus`, with `departureTimeUtc`, `estimatedArrivalTimeUtc`, flat `baseFareEtb` ($> 0$), and `TripStatus` (`BR-017`–`BR-025`).
* **`TripSeatInventory`:** Composed by `Trip`. Materializes every bookable `BusSeatTemplate` into a trip-specific seat row tracking live `SeatStatus` (`AVAILABLE`, `HELD`, `BOOKED`), `seatHoldId`, and `holdExpiresAtUtc` for row-locked concurrency control (`BR-026`, `NFR-027`).
* **`StaffTripAssignment`:** Explicitly binds an active `OperatorUser` (staff) to a `Trip` for online/offline ticket verification (`FR-017`, `BR-056`).

### Package 3: Booking
* **`SeatHold`:** Groups $1$–$5$ `TripSeatInventory` rows locked atomically for $10$ minutes (`OD-001`, `OD-002`) by one `Passenger` on one `Trip`. Supports manual release (`FR-048`) and scheduled expiration (`FR-047`).
* **`Booking`:** Parent reservation record (`bookingReference`, `seatCount`, `unitFareEtb`, `totalAmountEtb`, `BookingStatus`). Never hard-deleted (`BR-040`) and maintains a lifecycle strictly separate from `PaymentTransaction` (`BR-039`).
* **`BookingPassenger`:** Composed by `Booking` ($1$–$5$ instances). Maps one individual traveler (`travelerFullName`, `travelerPhone`, optional `idReference`) 1-to-1 to one `TripSeatInventory` (`BR-036`, `BR-037`).

### Package 4: Payment
* **`PaymentTransaction`:** Tracks each Chapa Sandbox checkout attempt (`merchantTxRef`, `gatewayTxId`, `amountEtb`, `currency = "ETB"`, `PaymentStatus`). Enforces webhook idempotency via unique `merchantTxRef` (`BR-044`, `BR-045`) and supports retries (`FR-056`).
* **`RefundTransaction`:** Linked to an originating `PaymentTransaction` and `Booking`. Records tiered refund calculation ($100\%$ or $80\%$, `OD-005`), disbursement reference, and `RefundStatus` (`PENDING`, `COMPLETED`, `FAILED`) while enforcing non-over-refunding (`BR-049`).

### Package 5: Ticketing & Verification
* **`ElectronicTicket`:** Issued 1-to-1 per `BookingPassenger` upon booking confirmation (`BR-050`). Holds globally unique `ticketCode`, compact `qrPayload`, Ed25519 `qrSignature` (`NFR-004`), and `TicketStatus` (`ACTIVE`, `USED`, `CANCELLED`, `EXPIRED`).
* **`TicketVerificationLog`:** Immutable central record of every boarding verification attempt (valid or rejected), capturing `verifierUserId`, `mode` (`ONLINE` / `OFFLINE_SYNC`), `outcome`, `deviceId`, `scannedAtUtc`, and `syncedAtUtc` (`BR-057`).
* **`OfflineSyncPackage`:** Transient/value object compiled by the backend for assigned staff containing minimized boarding fields (excluding emails, full phones, payment data per `NFR-033`) and the asymmetric **public** verification key (`NFR-004`).
* **`OfflineVerificationRecord`:** Client-generated offline scan record stored in browser IndexedDB with unique `logUuid` for idempotent upload (`NFR-012`) and `OfflineSyncStatus`.
* **`SyncConflictRecord`:** Created when an uploaded offline scan collides with an already `USED` (`DUPLICATE_CONFLICT`) or centrally `CANCELLED` (`CANCELLED_CONFLICT`) ticket. Preserves both records without silent overwrite for Operator Manager resolution under `OD-008` (`BR-065`).

### Package 6: Notification & Administration
* **`NotificationRecord`:** Decoupled bilingual notification entry (`FCM_PUSH` or `EMAIL`) with `deliveryStatus` and `retryCount` (up to $3$ retries, `FR-090`) so provider outages never roll back core transactions (`BR-069`).
* **`PlatformPolicyConfig`:** Admin-managed configuration storing locked v1.0 defaults (`seatHoldMinutes = 10`, `maxPassengersPerBooking = 5`, `bookingCutoffMinutes = 60`, `cancellationDeadlineHours = 24`, `fullRefundHours = 48`, `partialRefundPercent = 80`) (`FR-097`, `OD-001`–`OD-005`).
* **`AuditLog`:** Append-only, immutable record of security, administrative, financial, and conflict-reconciliation events (`FR-099`–`FR-102`, `BR-073`).

---

## 4. Relationship and Multiplicity Explanations

| Relationship | Type | Multiplicity | Ownership & Domain Semantics |
|---|---|---|---|
| `Operator` — `Bus` | Aggregation | `1` to `0..*` | An operator owns zero or more buses; every bus belongs to exactly one operator (`BR-010`). |
| `Operator` — `Trip` | Aggregation | `1` to `0..*` | An operator manages multiple trips; every trip belongs to one approved operator (`BR-018`). |
| `DirectRoute` — `Location` | Association (x2) | `0..*` to `1` | Each direct route references exactly one origin `Location` and one distinct destination `Location` (`BR-014`). |
| `Bus` — `BusSeatTemplate` | Composition | `1` to `1..*` | A bus owns its seat layout grid; seat templates have no lifecycle independent of their bus (`BR-011`). |
| `Trip` — `DirectRoute` / `Bus` | Association | `0..*` to `1` | Each trip follows exactly one `DirectRoute` and is assigned exactly one `Bus` owned by the same operator (`BR-018`). |
| `Trip` — `TripSeatInventory` | Composition | `1` to `1..*` | Each trip owns its live seat inventory initialized from the assigned bus's bookable seat templates (`FR-042`). |
| `Passenger` — `Booking` | Association | `1` to `0..*` | Every booking is owned by one authenticated `Passenger` (`BR-034`). |
| `Booking` — `BookingPassenger` | Composition | `1` to `1..5` | One parent booking contains between $1$ and $5$ traveler-seat assignments (`BR-031`, `BR-036`). |
| `BookingPassenger` — `ElectronicTicket` | Association | `1` to `0..1` | Zero tickets exist while `PENDING_PAYMENT`/`EXPIRED`; exactly one `ElectronicTicket` is issued per traveler-seat pair upon `CONFIRMED` (`BR-050`). |
| `Booking` — `PaymentTransaction` | Association | `1` to `0..*` | A booking may have zero payments (before initiation) or multiple attempts (retries after `FAILED`, `FR-056`), with at most one `SUCCESSFUL` settlement. |
| `PaymentTransaction` — `RefundTransaction` | Association | `1` to `0..*` | Every refund references its originating `PaymentTransaction` (`BR-049`). |
| `ElectronicTicket` — `TicketVerificationLog` | Association | `1` to `0..*` | Every online or synced offline scan (valid or rejected) creates an audit log referencing the ticket and verifier (`BR-057`). |

---

## 5. Class Constraints (Domain Invariants)

These OCL-style invariants govern the class model and directly inform future PostgreSQL constraints and NestJS domain guards:

1. **Multi-Operator Data Isolation (`BR-005`, `FR-014`):**
   * `Trip.operatorId == Trip.route.operatorId == Trip.bus.operatorId`
   * `StaffTripAssignment.staffUser.operatorId == StaffTripAssignment.trip.operatorId`
   * `ElectronicTicket.operatorId == ElectronicTicket.trip.operatorId`
2. **Direct Route Integrity (`BR-013`, `BR-014`, `BR-015`):**
   * `DirectRoute.originLocationId != DirectRoute.destinationLocationId`
   * Unique active `(operatorId, originLocationId, destinationLocationId)` per operator.
3. **Trip Scheduling & Bus Non-Overlap (`BR-017`, `BR-019`, `BR-020`):**
   * `Trip.estimatedArrivalTimeUtc > Trip.departureTimeUtc`
   * `Trip.baseFareEtb > 0`
   * No two non-cancelled `Trip` instances referencing the same `busId` may have overlapping `[departureTimeUtc, estimatedArrivalTimeUtc]` windows.
4. **Booking Capacity & 1-to-1 Seat Mapping (`BR-026`, `BR-031`, `BR-036`, `OD-002`):**
   * `1 <= Booking.seatCount <= 5` and `Booking.bookingPassengers.size() == Booking.seatCount`
   * All `BookingPassenger.tripSeatId` values within a `Booking` are distinct and belong to `Booking.tripId`.
   * `Booking.totalAmountEtb == Booking.unitFareEtb * Booking.seatCount`
5. **Unique Ticket & QR Identifiers (`BR-050`, `BR-051`):**
   * `ElectronicTicket.ticketCode` is globally unique; `ElectronicTicket.bookingPassengerId` is unique (1-to-1).
6. **Financial & Refund Invariants (`BR-042`, `BR-044`, `BR-049`):**
   * `PaymentTransaction.merchantTxRef` is globally unique; `PaymentTransaction.currency == "ETB"`.
   * $\sum(\text{RefundTransaction.amountEtb where status = COMPLETED}) \le \text{PaymentTransaction.amountEtb}$.
7. **Offline Sync & Conflict Immutability (`BR-064`, `BR-065`, `NFR-031`):**
   * `OfflineVerificationRecord.logUuid` is globally unique for idempotent batch uploads.
   * `SyncConflictRecord.isResolved == true` requires non-empty `resolutionNote` and `resolvedByManager.operatorId == SyncConflictRecord.operatorId`.

---

## 6. Class Model Requirements Traceability

| Package / Classes | Mapped Functional Requirements (SRS) | Mapped Business Rules (BRS) | Mapped NFRs / ODs |
|---|---|---|---|
| `User`, `Passenger`, `OperatorUser`, `SystemAdministrator`, `RefreshToken`, `Operator` | `FR-001`–`FR-018`, `FR-098`, `FR-106` | `BR-001`–`BR-008`, `BR-074` | `NFR-001`, `NFR-002`, `NFR-022`, `NFR-023`, `CD-04` |
| `Location`, `DirectRoute`, `Bus`, `BusSeatTemplate`, `Trip`, `TripSeatInventory`, `StaffTripAssignment` | `FR-017`, `FR-019`–`FR-043`, `FR-103`, `FR-107` | `BR-009`–`BR-027` | `NFR-008`, `NFR-027`, `CD-07`, `OD-003`, `ASM-03` |
| `SeatHold`, `Booking`, `BookingPassenger` | `FR-044`–`FR-052`, `FR-083`–`FR-084`, `FR-105` | `BR-026`–`BR-040`, `BR-066` | `NFR-010`, `NFR-027`, `NFR-029`, `OD-001`, `OD-002`, `OD-004`, `OD-009` |
| `PaymentTransaction`, `RefundTransaction` | `FR-053`–`FR-061`, `FR-085`–`FR-086`, `FR-094`, `FR-096` | `BR-039`, `BR-041`–`BR-049`, `BR-067`, `BR-071` | `NFR-006`, `NFR-012`, `NFR-028`, `NFR-029`, `CD-05`, `OD-005`, `OD-006` |
| `ElectronicTicket`, `TicketVerificationLog`, `OfflineSyncPackage`, `OfflineVerificationRecord`, `SyncConflictRecord` | `FR-062`–`FR-082`, `FR-104`, `FR-105` | `BR-050`–`BR-065` | `NFR-004`, `NFR-009`, `NFR-012`, `NFR-015`, `NFR-030`, `NFR-031`, `NFR-033`, `CD-06`, `CD-08`, `OD-008` |
| `NotificationRecord`, `PlatformPolicyConfig`, `AuditLog` | `FR-087`–`FR-090`, `FR-095`, `FR-097`, `FR-099`–`FR-102`, `FR-107` | `BR-068`–`BR-070`, `BR-073`, `BR-074` | `NFR-011`, `NFR-028`, `NFR-032`, `OD-010`, `ASM-02` |