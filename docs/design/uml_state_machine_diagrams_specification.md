# BusTicket Ethiopia — UML State Machine Diagrams Specification

**Document ID:** BTE-SM-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-BRS-1.1 Section 11 (`BR-001`–`BR-074`), BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-029`), BTE-ODAR-1.1 (`OD-001`–`OD-010`).  
**Companion Document:** `uml_class_diagram_specification.md` (`BTE-CD-1.0`)

---

## 1. Overview & Decoupled State Architecture

Per `BR-039`, `BR-046`, and `NFR-029`, BusTicket Ethiopia enforces **five independent domain state machines** so that financial settlements, seat reservations, individual boarding credentials, trip operations, and offline synchronization never conflate or silently overwrite one another. Every state name below matches **BTE-BRS-1.1 Section 11** verbatim.

---

## 2. Booking Lifecycle State Machine (`SM-01`)

### PlantUML Source
```plantuml
@startuml BTE_SM01_Booking
skinparam shadowing false
skinparam StateBackgroundColor #F8FAFC
skinparam StateBorderColor #334155
skinparam ArrowColor #334155

title SM-01: Booking Lifecycle State Machine

[*] --> PENDING_PAYMENT : createBooking() [hold active & travelers valid]

PENDING_PAYMENT --> CONFIRMED : paymentVerified() [seats still held & amount == totalAmountEtb]
PENDING_PAYMENT --> EXPIRED : holdTimeout() [nowUtc >= holdExpiresAtUtc]
PENDING_PAYMENT --> EXPIRED : releaseHoldManually() [passenger abandons checkout]

CONFIRMED --> CANCELLED : passengerCancel() [nowUtc <= departure - 24h & all tickets ACTIVE]
CONFIRMED --> CANCELLED : operatorCancelTrip() [trip transitioned to CANCELLED]
CONFIRMED --> COMPLETED : tripCompleted() [trip transitioned to COMPLETED]

EXPIRED --> [*]
CANCELLED --> [*]
COMPLETED --> [*]
@enduml
```

### Key Guard Conditions & Business Rules
* **`PENDING_PAYMENT` $\rightarrow$ `CONFIRMED`:** Triggered exclusively by backend-verified Chapa payment (`BR-042`) while seats remain locked to this booking.
* **`PENDING_PAYMENT` $\rightarrow$ `EXPIRED`:** Triggered automatically after $10$ minutes (`OD-001`, `FR-047`) or immediately on manual hold abandonment (`FR-048`).
* **`CONFIRMED` $\rightarrow$ `CANCELLED`:** Full-booking cancellation only (`OD-009`), permitted $\ge 24$ hours before departure (`OD-004`) when zero tickets are `USED` (`BR-066`), or unconditionally when the operator cancels the trip (`BR-025`).

---

## 3. Payment Transaction State Machine (`SM-02`)

### PlantUML Source
```plantuml
@startuml BTE_SM02_Payment
skinparam shadowing false
skinparam StateBackgroundColor #F8FAFC
skinparam StateBorderColor #334155
skinparam ArrowColor #334155

title SM-02: PaymentTransaction Lifecycle State Machine

[*] --> PENDING : initiatePayment() [booking == PENDING_PAYMENT & hold active]

PENDING --> SUCCESSFUL : webhookVerified() [Chapa status == success & seats locked & amount/ETB valid]
PENDING --> FAILED : webhookVerified() [Chapa status == failed/cancelled/timeout]
PENDING --> RECONCILIATION_REQUIRED : webhookVerified() [Chapa status == success & hold expired / seats unavailable]

SUCCESSFUL --> PARTIALLY_REFUNDED : refundCompleted() [0 < cumulativeRefund < amountEtb (80% tier)]
SUCCESSFUL --> REFUNDED : refundCompleted() [cumulativeRefund == amountEtb (100% tier)]
PARTIALLY_REFUNDED --> REFUNDED : refundCompleted() [cumulativeRefund == amountEtb]
RECONCILIATION_REQUIRED --> REFUNDED : fullRefundCompleted() [100% reconciliation refund settled]

FAILED --> [*]
REFUNDED --> [*]
@enduml
```

### Key Guard Conditions & Business Rules
* **`PENDING` $\rightarrow$ `RECONCILIATION_REQUIRED`:** Protects against late verified payments arriving after seat-hold expiry (`FR-061`, `BR-033`, `BR-048`); prevents double-booking and queues a mandatory $100\%$ refund.
* **`SUCCESSFUL` $\rightarrow$ `PARTIALLY_REFUNDED` / `REFUNDED`:** Driven by completed `RefundTransaction` records under the tiered schedule (`OD-005`: $100\%$ if $\ge 48\text{h}$, $80\%$ if $24$–$48\text{h}$) while enforcing `BR-049` (cumulative refunds $\le$ original paid amount).

---

## 4. Electronic Ticket State Machine (`SM-03`)

### PlantUML Source
```plantuml
@startuml BTE_SM03_ElectronicTicket
skinparam shadowing false
skinparam StateBackgroundColor #F8FAFC
skinparam StateBorderColor #334155
skinparam ArrowColor #334155

title SM-03: ElectronicTicket Lifecycle State Machine

[*] --> ACTIVE : issueTicket() [parent Booking transitioned to CONFIRMED]

ACTIVE --> USED : verifyOnline() [valid signature & assigned staff & trip match]
ACTIVE --> USED : syncOfflineValidScan() [central ticket still ACTIVE & no conflict]
ACTIVE --> CANCELLED : bookingCancelled() [passenger or operator cancellation]
ACTIVE --> EXPIRED : tripCompleted() [unscanned ticket when Trip -> COMPLETED]

USED --> [*]
CANCELLED --> [*]
EXPIRED --> [*]
@enduml
```

### Key Guard Conditions & Business Rules
* **Single-Use Boarding (`BR-054`):** `USED` is a terminal state; any subsequent online scan is rejected with `ALREADY_USED`, and any offline cross-device scan is flagged as `DUPLICATE_CONFLICT` (`SM-05`).
* **Automatic Expiration (`BR-058`):** Any `ACTIVE` ticket not scanned by the time its parent `Trip` reaches `COMPLETED` automatically transitions to `EXPIRED`.

---

## 5. Trip Lifecycle State Machine (`SM-04`)

### PlantUML Source
```plantuml
@startuml BTE_SM04_Trip
skinparam shadowing false
skinparam StateBackgroundColor #F8FAFC
skinparam StateBorderColor #334155
skinparam ArrowColor #334155

title SM-04: Trip Lifecycle State Machine

[*] --> DRAFT : createTrip() [valid route, active bus, fare > 0, no overlap]
[*] --> PUBLISHED : createAndPublishTrip() [operator APPROVED & seat inventory initialized]

DRAFT --> PUBLISHED : publishTrip() [operator APPROVED & departure > nowUtc & seats initialized]
DRAFT --> CANCELLED : cancelDraft() [operator manager cancels before publishing]

PUBLISHED --> DEPARTED : markDeparted() [nowUtc >= departureTimeUtc]
PUBLISHED --> CANCELLED : cancelTrip() [operator manager cancels; triggers 100% refunds]

DEPARTED --> COMPLETED : completeTrip() [arrival reached; expires unscanned ACTIVE tickets]

CANCELLED --> [*]
COMPLETED --> [*]
@enduml
```

### Key Guard Conditions & Business Rules
* **Search Visibility (`BR-021`, `BR-022`):** Only `PUBLISHED` trips belonging to `APPROVED` operators are searchable, and new bookings close $1$ hour before departure (`OD-003`).
* **Cascading Cancellation (`BR-025`, `FR-034`):** Transitioning `PUBLISHED` $\rightarrow$ `CANCELLED` atomically cancels all `CONFIRMED` bookings and `ACTIVE` tickets and initiates $100\%$ refunds.

---

## 6. Offline Verification Synchronization Record State Machine (`SM-05`)

### PlantUML Source
```plantuml
@startuml BTE_SM05_OfflineSyncRecord
skinparam shadowing false
skinparam StateBackgroundColor #F8FAFC
skinparam StateBorderColor #334155
skinparam ArrowColor #334155

title SM-05: OfflineVerificationRecord Synchronization State Machine

[*] --> PENDING_SYNC : recordOfflineScan() [valid or rejected local scan saved in IndexedDB]

PENDING_SYNC --> SYNCED : uploadBatch() [central ticket ACTIVE -> USED, or rejected scan logged]
PENDING_SYNC --> DUPLICATE_CONFLICT : uploadBatch() [valid offline scan & central ticket already USED]
PENDING_SYNC --> CANCELLED_CONFLICT : uploadBatch() [valid offline scan & central ticket CANCELLED]

DUPLICATE_CONFLICT --> RESOLVED : resolveConflict() [Operator Manager submits outcome & note (OD-008)]
CANCELLED_CONFLICT --> RESOLVED : resolveConflict() [Operator Manager submits outcome & note (OD-008)]

SYNCED --> [*]
RESOLVED --> [*]
@enduml
```

### Key Guard Conditions & Business Rules
* **Non-Destructive Conflict Preservation (`BR-064`, `BR-065`, `NFR-031`):** Uploaded offline scans never silently overwrite an existing `USED` or `CANCELLED` central ticket.
* **Mandatory Manager Review (`OD-008`, `FR-082`):** Both `DUPLICATE_CONFLICT` and `CANCELLED_CONFLICT` require an Operator Manager to record a resolution outcome and mandatory note, writing an immutable `AuditLog` entry before reaching `RESOLVED`.

---

## 7. State Machine Requirements Traceability

| State Machine | Authoritative BRS Section | Mapped Functional Requirements | Mapped Business Rules & ODs |
|---|---|---|---|
| **SM-01: Booking** | BTE-BRS-1.1 §11.1 | `FR-047`, `FR-048`, `FR-051`, `FR-060`, `FR-083`, `FR-084` | `BR-029`, `BR-039`, `BR-040`, `BR-066`, `OD-001`, `OD-004`, `OD-009` |
| **SM-02: PaymentTransaction** | BTE-BRS-1.1 §11.2 | `FR-054`, `FR-056`–`FR-061`, `FR-085`, `FR-086` | `BR-033`, `BR-042`, `BR-045`–`BR-049`, `BR-067`, `OD-005`, `OD-006` |
| **SM-03: ElectronicTicket** | BTE-BRS-1.1 §11.3 | `FR-062`, `FR-071`, `FR-073`, `FR-080`, `FR-084` | `BR-050`, `BR-054`, `BR-055`, `BR-058` |
| **SM-04: Trip** | BTE-BRS-1.1 §11.5 | `FR-030`–`FR-034`, `FR-037` | `BR-017`–`BR-025`, `OD-003` |
| **SM-05: OfflineVerificationRecord** | BTE-BRS-1.1 §11.4 | `FR-076`, `FR-079`–`FR-082`, `FR-099` | `BR-061`, `BR-063`–`BR-065`, `BR-073`, `OD-008`, `NFR-031` |