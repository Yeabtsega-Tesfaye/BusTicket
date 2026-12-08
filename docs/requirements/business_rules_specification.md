# BusTicket Ethiopia — Business Rules Specification (BRS)

**Document ID:** BTE-BRS-1.1  
**Document Version:** 1.1 (Locked Baseline for Academic Supervisor Review & Design Phase)  
**Scope:** Binding domain policies, invariants, and state transition models governing BusTicket Ethiopia.

---

## 1. Multi-Operator Isolation and Access Control

| Rule ID | Business Rule |
|---|---|
| **BR-001** | Every user account shall be uniquely identifiable by email address and/or phone number across the platform. |
| **BR-002** | Access to all non-public platform operations requires valid authentication. |
| **BR-003** | User capabilities are strictly constrained by assigned role (`PASSENGER`, `OPERATOR_MANAGER`, `OPERATOR_STAFF`, `SYSTEM_ADMIN`). |
| **BR-004** | A bus operator must be explicitly approved (`APPROVED`) by a System Administrator (following offline verification of valid legal transport licenses) before publishing trips or accepting passenger bookings. |
| **BR-005** | **Multi-Operator Isolation:** An Operator Manager or Operator Staff member may view and act exclusively upon buses, routes, trips, bookings, tickets, staff, and reports belonging to their own operator; cross-operator access is strictly prohibited. |
| **BR-006** | **Admin vs. Operator Separation:** System Administrators govern platform-level entities (operator onboarding, shared locations, policies, platform monitoring, and audit logs) and do not perform operational ticket boarding scans on behalf of independent operators. |
| **BR-007** | Every Operator Staff account must belong to exactly one active bus operator. |
| **BR-008** | A `SUSPENDED` operator cannot publish new trips or receive new bookings; previously confirmed bookings remain accessible for fulfillment, cancellation, or refund resolution. |

---

## 2. Locations, Buses, and Direct Routes

| Rule ID | Business Rule |
|---|---|
| **BR-009** | Intercity cities and terminals are standardized centrally by System Administrators (with both English and Amharic names) to guarantee consistent search matching across operators. |
| **BR-010** | Every bus belongs to exactly one operator and must have a unique registration/plate number. |
| **BR-011** | Every active bus must have a complete seating configuration where every bookable seat label is unique within that bus. |
| **BR-012** | A bus's seating configuration is immutable while the bus is assigned to any future published trip with active seat holds or confirmed bookings. |
| **BR-013** | **Direct Routes Only:** Every route and trip represents a single direct journey from its defined origin to its defined destination; intermediate stops, mid-route passenger boarding, and mid-route destination changes are excluded. |
| **BR-014** | A valid route must link two distinct active locations (`origin_location_id` $\neq$ `destination_location_id`). |
| **BR-015** | An operator shall not maintain duplicate active direct routes with identical origin and destination locations. |
| **BR-016** | A bus or route cannot be deactivated while referenced by future published trips holding active seat holds or confirmed bookings. |
| **BR-017** | The same bus cannot be assigned to two trips whose scheduled operating windows overlap. |

---

## 3. Trips and Scheduling

| Rule ID | Business Rule |
|---|---|
| **BR-018** | Every trip must belong to one approved operator and reference a route and active bus owned by that exact same operator. |
| **BR-019** | A trip's departure date/time must be in the future at creation, and its estimated arrival date/time must be strictly later than its departure date/time. |
| **BR-020** | Every published trip must specify a strictly positive flat base fare per seat in Ethiopian Birr (`fare` $>$ $0$ ETB); age-based discounts and seat-tier pricing are excluded in v1.0. |
| **BR-021** | Only trips in `PUBLISHED` status with complete metadata and initialized seat inventories are visible in passenger trip search. |
| **BR-022** | A trip shall reject all new seat holds and bookings once the current time reaches or passes $\text{departure\_time} - 1\text{ hour}$ (OD-003). |
| **BR-023** | Trips in `CANCELLED`, `DEPARTED`, or `COMPLETED` status cannot accept new seat holds or bookings. |
| **BR-024** | Any material schedule change (departure time shift or bus reassignment) to a trip with confirmed bookings requires notifying all affected passengers. |
| **BR-025** | Cancelling a trip automatically cancels all confirmed bookings and active tickets on that trip and entitles affected passengers to a $100\%$ refund. |

---

## 4. Seat Reservation and Concurrency

| Rule ID | Business Rule |
|---|---|
| **BR-026** | **Single Seat Allocation Invariant:** A given seat on a given trip can have at most one active `HELD` or `BOOKED` allocation at any instant. |
| **BR-027** | Only seats currently in `AVAILABLE` status may be placed into a temporary hold. |
| **BR-028** | Selected seats are held temporarily for **$10$ minutes** (OD-001). |
| **BR-029** | If payment verification does not complete before the $10$-minute hold deadline, the hold expires, the seats automatically return to `AVAILABLE`, and the pending booking transitions to `EXPIRED`. |
| **BR-030** | **Backend Authority:** Seat availability validation and atomic locking are enforced exclusively on the backend; client-side availability checks are advisory only. |
| **BR-031** | The number of seats in a single booking must be at least $1$, cannot exceed **$5$ passengers** (OD-002), and cannot exceed the trip's currently available seat count. |
| **BR-032** | Multi-seat hold requests are atomic (all-or-nothing): if any requested seat is unavailable, zero seats are held. |
| **BR-033** | **Expired Hold Protection:** A late payment arriving after hold expiration must never overwrite or displace another passenger's subsequent hold or confirmed booking for the same seat. |

---

## 5. Multi-Passenger Bookings

| Rule ID | Business Rule |
|---|---|
| **BR-034** | Every booking must be owned by a single authenticated Passenger account. |
| **BR-035** | Every parent booking shall have a globally unique human-readable booking reference. |
| **BR-036** | One parent booking may contain multiple travelers ($1$ to $5$), mapped strictly 1-to-1 to distinct selected seats on a single trip. |
| **BR-037** | Every seat within a booking must have individual traveler details (full name and contact information) recorded before payment initiation. |
| **BR-038** | Total booking payable amount equals the trip's unit fare at booking creation multiplied by the number of reserved seats ($\text{total\_amount} = \text{unit\_fare} \times \text{seat\_count}$). |
| **BR-039** | Booking status and Payment status are distinct domain states and must never be conflated. |
| **BR-040** | Historical booking records (whether `CONFIRMED`, `CANCELLED`, `EXPIRED`, or `COMPLETED`) must never be hard-deleted. |

---

## 6. Online Payments and Reconciliation

| Rule ID | Business Rule |
|---|---|
| **BR-041** | Every payment transaction must reference exactly one valid booking. |
| **BR-042** | **Mandatory Backend Verification:** A booking transitions to `CONFIRMED` exclusively after the backend verifies payment success, paid amount, currency (`ETB`), and reference directly with Chapa. Client-side success callbacks alone shall never confirm a booking. |
| **BR-043** | Incoming gateway webhooks lacking valid cryptographic signature verification shall be rejected and logged. |
| **BR-044** | Every payment transaction must store a unique internal merchant reference and external gateway transaction identifier. |
| **BR-045** | **Callback Idempotency:** Repeated webhooks or verification responses for the same payment reference must not trigger duplicate confirmations, seat allocations, or ticket issuances. |
| **BR-046** | Payment transactions must explicitly distinguish `PENDING`, `SUCCESSFUL`, `FAILED`, `RECONCILIATION_REQUIRED`, `REFUNDED`, and `PARTIALLY_REFUNDED` states. |
| **BR-047** | `PENDING` and `FAILED` payments shall never confirm a booking or issue electronic tickets. |
| **BR-048** | If a verified payment succeeds after its hold expired and the reserved seats are no longer available, the payment must be flagged `RECONCILIATION_REQUIRED` and queued for full refund without confirming the expired booking. |
| **BR-049** | Every refund must reference its originating `SUCCESSFUL` payment transaction, and cumulative refunds for a payment shall never exceed the original paid amount. |

---

## 7. Individual Electronic Tickets and QR Verification

| Rule ID | Business Rule |
|---|---|
| **BR-050** | **Individual Ticketing:** Upon booking confirmation, every traveler-seat pair in the booking receives its own individual electronic ticket. |
| **BR-051** | Every electronic ticket has a globally unique ticket identifier and its own unique cryptographically signed QR code payload. |
| **BR-052** | Every individual ticket remains permanently associated with its parent booking, trip, owning operator, seat label, and named traveler. |
| **BR-053** | A ticket is valid exclusively for its designated trip, travel date, and owning operator. |
| **BR-054** | **Single-Use Boarding:** A ticket successfully validated and transitioned to `USED` cannot be validated for boarding again. |
| **BR-055** | Tickets in `CANCELLED` or `EXPIRED` status must always be rejected at verification. |
| **BR-056** | Only Operator Staff assigned to the trip (or the owning Operator Manager) may verify tickets for that trip. |
| **BR-057** | Every online ticket verification attempt (accepted or rejected) must be recorded with verifier ID, timestamp, mode, and outcome. |
| **BR-058** | Unscanned `ACTIVE` tickets automatically transition to `EXPIRED` once their associated trip is marked `COMPLETED`. |

---

## 8. Offline Verification and Synchronization

| Rule ID | Business Rule |
|---|---|
| **BR-059** | Staff must synchronize assigned trip manifests and public verification keys before operating offline; tickets absent from the synchronized manifest cannot be positively accepted offline. |
| **BR-060** | Offline ticket verification validates cryptographic signature integrity, trip/operator binding, synchronized `ACTIVE` state, and local scan history. |
| **BR-061** | Every offline scan must be stored locally with ticket ID, staff ID, device identifier, verification result, and local UTC timestamp. |
| **BR-062** | **Same-Device Duplicate Protection:** Scanning a ticket already validated on the same offline device must immediately reject the scan as `ALREADY_SCANNED_LOCALLY`. |
| **BR-063** | **Explicit Offline Boundary:** Offline scanning cannot guarantee global real-time duplicate prevention across multiple simultaneously disconnected devices; cross-device duplicates are detected post-hoc during synchronization. |
| **BR-064** | Offline verification records must be uploaded idempotently when internet connectivity returns without silently overwriting conflicting central records. |
| **BR-065** | Cross-device duplicate validations (`DUPLICATE_CONFLICT`) follow **First-Timestamp-Wins + Mandatory Operator Manager Review**; offline validations of tickets cancelled centrally after sync (`CANCELLED_CONFLICT`) preserve central `CANCELLED` status and alert the Operator Manager (OD-008). |

---

## 9. Cancellations, Refunds, Notifications, and Localization

| Rule ID | Business Rule |
|---|---|
| **BR-066** | Passenger-initiated cancellation is permitted only as a **full-booking cancellation** (OD-009) for `CONFIRMED` bookings containing exclusively unused (`ACTIVE`) tickets at least **$24$ hours before departure** (OD-004). |
| **BR-067** | Passenger-initiated refunds follow the locked tiered schedule (OD-005): $100\%$ if cancelled $\ge 48\text{h}$ before departure, $80\%$ if cancelled $24$–$48\text{h}$ before departure, and $0\%$ if $< 24\text{h}$; operator-initiated trip cancellations mandate a $100\%$ refund. |
| **BR-068** | Booking confirmations, payment outcomes, trip cancellations/reschedules, and cancellation/refund completions must trigger passenger notifications. |
| **BR-069** | External notification delivery failures must never roll back a valid booking, payment, or cancellation transaction. |
| **BR-070** | Notification messages must not include passwords, authentication tokens, or sensitive payment instrument credentials. |
| **BR-074** | **Bilingual Passenger Support:** All passenger-facing UI screens, validation messages, e-ticket labels, and lifecycle notifications shall be supported in both **English (`en`)** and **Amharic (`am`)**. |

---

## 10. Reporting and Auditability

| Rule ID | Business Rule |
|---|---|
| **BR-071** | Financial reports must derive totals exclusively from immutable payment and refund transaction logs, explicitly distinguishing gross confirmed revenue, refunded amounts, and net revenue. |
| **BR-072** | Operators can view reports solely for their own operational records; System Administrators can view platform-wide aggregated and operator-comparative reports. |
| **BR-073** | Security-sensitive, administrative, financial, and conflict-reconciliation actions must generate immutable, append-only audit log entries. |

---

## 11. Authoritative Domain State Models

### 11.1 Booking Lifecycle States
* `PENDING_PAYMENT`: Parent booking created with active $10$-minute seat hold; awaiting verified payment.
* `CONFIRMED`: Payment verified by backend; seats permanently `BOOKED`; individual e-tickets issued.
* `EXPIRED`: Seat hold elapsed before verified payment completion; seats released.
* `CANCELLED`: Cancelled by passenger (within policy) or operator (trip cancellation); active tickets invalidated.
* `COMPLETED`: Associated trip has concluded.

### 11.2 Payment Transaction States *(Managed Independently from Booking)*
* `PENDING`: Gateway session initiated; awaiting verified outcome.
* `SUCCESSFUL`: Verified paid in full (`ETB`) by backend inquiry.
* `FAILED`: Declined, cancelled by payer, or timed out at gateway.
* `RECONCILIATION_REQUIRED`: Gateway confirmed payment after hold expiry and seats were unavailable; queued for mandatory full refund.
* `PARTIALLY_REFUNDED`: Partial refund ($80\%$ tier) completed against original payment.
* `REFUNDED`: Full original payment amount ($100\%$) refunded.

### 11.3 Individual Electronic Ticket States
* `ACTIVE`: Issued for a confirmed booking and valid for boarding.
* `USED`: Successfully verified for boarding (online or synced from offline).
* `CANCELLED`: Invalidated due to booking or trip cancellation.
* `EXPIRED`: Unused ticket after associated trip completion.

### 11.4 Offline Verification Sync States
* `PENDING_SYNC`: Recorded locally in IndexedDB; awaiting upload.
* `SYNCED`: Reconciled cleanly with central backend.
* `DUPLICATE_CONFLICT`: Ticket was already marked `USED` by another device prior to upload; awaits Operator Manager resolution.
* `CANCELLED_CONFLICT`: Ticket was cancelled centrally after offline manifest download but scanned offline; awaits Operator Manager resolution.
* `RESOLVED`: Conflict reviewed and closed by Operator Manager with recorded resolution note.

### 11.5 Trip Lifecycle States
* `DRAFT` $\rightarrow$ `PUBLISHED` $\rightarrow$ `DEPARTED` $\rightarrow$ `COMPLETED` (or `PUBLISHED` $\rightarrow$ `CANCELLED`).