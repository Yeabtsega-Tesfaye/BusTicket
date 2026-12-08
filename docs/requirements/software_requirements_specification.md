# BusTicket Ethiopia — Software Requirements Specification (SRS)

**Document ID:** BTE-SRS-1.1  
**Document Version:** 1.1 (Locked Baseline for Academic Supervisor Review & Design Phase)  
**Standard Alignment:** ISO/IEC/IEEE 29148  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the finalized, testable functional requirements, non-functional requirements, external interfaces, and operational constraints for **BusTicket Ethiopia**. It serves as the authoritative engineering baseline for architecture design, database design, implementation, testing, and fourth-year Software Engineering project evaluation.

### 1.2 Scope
BusTicket Ethiopia is a centralized, multi-operator intercity bus ticketing platform enabling passengers to search direct intercity trips, reserve seats for one or more passengers, pay online through an external gateway (Chapa Sandbox), and obtain individual QR-coded electronic tickets via a bilingual (English/Amharic), screen-reader-accessible Flutter Android mobile application. Independent bus operators manage buses, direct routes, schedules, bookings, reports, and staff via a web dashboard—including camera-based online and offline QR ticket verification—while system administrators govern platform onboarding, shared locations, policies, monitoring, and audit logs through a dedicated web dashboard.

**Explicitly Out of Scope (v1.0):** iOS mobile build, intermediate route stops or mid-route boarding/alighting, real-time GPS vehicle tracking, dynamic/AI fare pricing, age-based discounts or seat-tier pricing, partial cancellation of multi-passenger bookings, non-bus transport modes, international routes, fleet maintenance accounting, and payroll systems.

### 1.3 Definitions and Acronyms

| Term / Acronym | Definition |
|---|---|
| **Passenger** | Registered end user booking tickets via the Flutter Android mobile application. |
| **Traveler** | Individual person named on a specific seat and electronic ticket within a booking (may be the booking Passenger or an accompanying person). |
| **Operator** | Independent Ethiopian intercity bus transportation company approved to operate on the platform. |
| **Operator Manager** | Authorized company user managing an operator's buses, routes, trips, staff, conflicts, and reports. |
| **Operator Staff** | Authorized company user assigned to verify passenger QR tickets for their operator's trips. |
| **System Administrator** | Platform-level administrator governing operator approvals, shared locations, policies, system monitoring, and audit logs. |
| **Direct Route** | Point-to-point route consisting strictly of one origin location and one distinct destination location with no intermediate passenger stops. |
| **Trip** | Specific scheduled departure of an assigned bus along a direct route on a defined date and time at a configured flat base fare. |
| **Booking** | Parent reservation record created by a Passenger for $1$ to $5$ seats/travelers on a single Trip. |
| **Seat Hold** | Time-limited ($10$-minute) atomic lock on selected seats while the Passenger completes traveler details and payment. |
| **E-Ticket** | Individual digital travel credential issued per passenger-seat pair upon booking confirmation, bearing a unique identifier and signed QR code. |
| **ETB / EAT** | Ethiopian Birr (currency) / East Africa Time (UTC+3). |
| **PWA** | Progressive Web Application capabilities (Service Worker + IndexedDB) enabling offline web dashboard verification. |
| **RBAC / PII / WCAG** | Role-Based Access Control / Personally Identifiable Information / Web Content Accessibility Guidelines. |

---

## 2. Overall Description

### 2.1 Product Perspective
BusTicket Ethiopia operates as a client-server, multi-tenant web and mobile platform:
* **Passenger Client:** Flutter Android mobile application (English & Amharic, Android TalkBack accessible) communicating with the backend via HTTPS REST APIs.
* **Management & Verification Clients:** Role-separated Operator Web Dashboard (with PWA offline verification module) and Administrator Web Dashboard communicating via HTTPS REST APIs.
* **Backend Core:** Modular Node.js/NestJS (TypeScript) REST API server implementing authentication, tenant isolation, transactional seat locking, payment verification, asymmetric ticket signing, offline sync reconciliation, and asynchronous notifications.
* **Database:** Centralized PostgreSQL relational database enforcing transactional ACID integrity.
* **External Systems:** Chapa Payment Gateway (Sandbox mode), Firebase Cloud Messaging (FCM), and transactional Email (SMTP/sandbox) notification service.

### 2.2 User Classes and Characteristics

| Role | Client Platform | Primary Responsibilities | Scope of Access |
|---|---|---|---|
| **Passenger** | Flutter Android App | Register, switch language (`en`/`am`), search trips, hold seats, book for $1$–$5$ travelers, pay online, view/present e-tickets, cancel eligible bookings. | Own profile, bookings, payments, and tickets only. |
| **Operator Manager** | Operator Web Dashboard | Manage own buses, seat layouts, direct routes, trips, staff, manifests, sync conflicts, and reports. | Own Operator tenant data exclusively. |
| **Operator Staff** | Operator Web Dashboard (Online/Offline) | Download assigned trip manifests, scan/verify QR tickets online or offline, synchronize offline scan logs. | Assigned trips within own Operator tenant exclusively. |
| **System Administrator** | Administrator Web Dashboard | Approve/suspend operators, manage shared bilingual locations and platform policies, monitor transactions, view platform reports and audit logs. | Platform-wide governance; cannot falsify operator boarding scans. |

### 2.3 Operating Environment
* **Mobile Client:** Android smartphones running **Android 8.0 (API 26)** or higher, with internet access for booking/payment, Android TalkBack compatibility, and local storage for offline ticket viewing.
* **Web Clients:** Modern non-incognito desktop and mobile/tablet browsers (Chrome, Firefox, Edge) with camera access (`getUserMedia`) over HTTPS and IndexedDB/Service Worker support for staff offline verification.
* **Backend & Database:** Linux/containerized Node.js LTS runtime hosting NestJS (TypeScript) connected to PostgreSQL 15+.

### 2.4 System Constraints (Confirmed Decisions)
1. Passenger application shall be built with **Flutter (Dart)** targeting **Android 8.0+ (API 26)**.
2. Operator and Administrator dashboards shall be **web-based applications**.
3. Backend services shall be implemented in **Node.js using NestJS and TypeScript**.
4. Persistent relational storage shall use **PostgreSQL**.
5. Multi-operator logical isolation shall prevent cross-operator data exposure.
6. All online payments shall use **Chapa (Sandbox)** verified exclusively on the backend.
7. One booking may include **multiple passengers (up to $5$)**, with **one individual e-ticket and one unique QR code generated per passenger**.
8. All routes and trips shall follow a **direct origin-to-destination model only**.
9. Staff QR verification shall run inside the **Operator Web Dashboard** using device cameras and support **offline verification** of pre-synchronized trips.
10. Passenger-facing interfaces and notifications shall support **English (`en`) and Amharic (`am`)**, and comply with **Android TalkBack / WCAG 2.1 AA** accessibility fundamentals.

### 2.5 Assumptions and Dependencies
Locked assumptions, external dependencies, and the 1-month delivery schedule are maintained in `outstanding_decisions_and_assumptions.md`.

---

## 3. Functional Requirements

### Module 1: Authentication and Authorization
* **FR-001:** The system shall allow an unregistered user to create a Passenger account via the mobile app by supplying full name, unique email address or Ethiopian phone number, and password, followed by account verification.
* **FR-002:** The system shall authenticate registered users (Passenger, Operator Manager, Operator Staff, System Administrator) using valid credentials and issue a short-lived access token and revocable refresh token.
* **FR-003:** The system shall allow any authenticated user to log out, immediately invalidating their active refresh token on the backend.
* **FR-004:** The system shall allow a user to initiate password recovery and reset their password using a single-use, time-limited verification code or token.
* **FR-005:** The system shall allow an authenticated user to change their password after validating their current password.
* **FR-006:** On every protected API request, the system shall validate authentication tokens, enforce Role-Based Access Control (RBAC), and verify operator tenant ownership, returning HTTP `401` or `403` for unauthorized access.

### Module 2: Passenger Management
* **FR-007:** The system shall allow an authenticated Passenger to view and update their profile attributes (full name, phone number, email, preferred language, and notification preferences).
* **FR-008:** The system shall allow an authenticated Passenger to view their booking history filtered by booking status (`PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `EXPIRED`).
* **FR-009:** The system shall allow a System Administrator to search, view, suspend, and reactivate Passenger accounts.
* **FR-106:** The Flutter passenger application shall allow users to switch the interface language between **English (`en`)** and **Amharic (`am`)** at any time from onboarding or profile settings, persisting the preference locally and in the user profile.

### Module 3: Operator Management
* **FR-010:** The system shall allow a prospective bus operator to submit a registration request containing company legal name, license/registration details, contact information, and initial Operator Manager credentials.
* **FR-011:** The system shall allow a System Administrator to review pending operator registrations and either approve them (activating the operator) or reject them with a mandatory rejection reason.
* **FR-012:** The system shall allow an approved Operator Manager to view and update their own company's contact details and profile metadata.
* **FR-013:** The system shall allow a System Administrator to suspend or reactivate an approved operator, preventing suspended operators from publishing new trips or accepting new bookings.
* **FR-014:** The system shall scope all Operator Manager and Operator Staff queries and mutations strictly to their associated `operator_id`, preventing visibility or modification of any other operator's resources.

### Module 4: Staff Management
* **FR-015:** The system shall allow an Operator Manager to create Operator Staff accounts bound exclusively to their operator.
* **FR-016:** The system shall allow an Operator Manager to view, update, deactivate, and reactivate Operator Staff accounts belonging to their operator.
* **FR-017:** The system shall allow an Operator Manager to assign and unassign active Operator Staff members to specific scheduled trips for ticket verification.
* **FR-018:** When an Operator Staff account is deactivated, the system shall revoke its active refresh tokens and deny subsequent online verification and offline synchronization downloads.

### Module 5: Bus Management
* **FR-019:** The system shall allow an Operator Manager to register a bus specifying a unique registration/plate number, vehicle model/class, and total seat capacity.
* **FR-020:** The system shall allow an Operator Manager to update bus metadata and operational status (`ACTIVE`, `MAINTENANCE`, `INACTIVE`).
* **FR-021:** The system shall prevent setting a bus to `INACTIVE` or `MAINTENANCE` if the bus is assigned to any future published trip with active seat holds or confirmed bookings until the bus is reassigned or the trip is cancelled.
* **FR-022:** The system shall allow an Operator Manager to list and filter all buses belonging to their operator.

### Module 6: Location Management
* **FR-023:** The system shall allow a System Administrator to create and update standardized Ethiopian cities and terminal locations including bilingual names (`name_en`, `name_am`), region, terminal name, and status.
* **FR-024:** The system shall allow a System Administrator to deactivate a location so it cannot be used in new routes while preserving historical route and trip integrity.
* **FR-025:** The system shall provide a list of active locations to Operator Managers (for route creation) and Passengers (for trip search selection in their active language).
* **FR-107:** Standardized locations stored by System Administrators shall hold both English and Amharic display names (`name_en`, `name_am`), and passenger notifications (booking confirmation, cancellation, schedule change) shall render in the passenger's selected language.

### Module 7: Route Management
* **FR-026:** The system shall allow an Operator Manager to create a direct route by selecting an active origin location, an active destination location, estimated travel duration, and approximate distance.
* **FR-027:** The system shall reject route creation if origin equals destination or if an active direct route with the same origin and destination already exists for that operator.
* **FR-028:** The system shall allow an Operator Manager to update non-breaking route metadata (estimated duration, distance) or deactivate a route belonging to their operator.
* **FR-029:** The system shall block deactivation of a route that is referenced by any future published trip with active holds or confirmed bookings.

### Module 8: Trip and Schedule Management
* **FR-030:** The system shall allow an Operator Manager to create a trip in `DRAFT` or `PUBLISHED` status by specifying an active direct route, an `ACTIVE` bus owned by the operator, departure date/time (EAT), estimated arrival date/time, and flat base fare in ETB.
* **FR-031:** The system shall reject trip creation or updates if departure time is in the past, estimated arrival time is not strictly after departure time, base fare is $\le 0$, or the assigned bus has an overlapping scheduled trip.
* **FR-032:** The system shall allow an Operator Manager to publish a validated `DRAFT` trip, making it searchable and bookable by passengers until the booking cutoff time ($1$ hour before departure).
* **FR-033:** The system shall allow an Operator Manager to reschedule a published trip's departure/arrival time or swap to another bus with an identical or compatible seat map, automatically queuing schedule-change notifications to all confirmed passengers.
* **FR-034:** The system shall allow an Operator Manager to cancel a scheduled trip, transitioning the trip to `CANCELLED`, blocking new bookings, cancelling all associated `CONFIRMED` bookings and `ACTIVE` e-tickets, initiating $100\%$ refund processing, and notifying affected passengers.
* **FR-035:** The system shall allow an Operator Manager to view a real-time passenger manifest for any of their trips showing traveler names, seat numbers, booking references, ticket statuses, and boarding verification timestamps.

### Module 9: Trip Search
* **FR-036:** The system shall allow a Passenger (authenticated or browsing) to search trips by selecting an origin location, a destination location, and a travel date.
* **FR-037:** The system shall return only `PUBLISHED` trips belonging to active operators whose booking cutoff time ($1$ hour before departure) has not elapsed, displaying operator name, bus class, departure/arrival times, fare (ETB), and current count of `AVAILABLE` seats.
* **FR-038:** The system shall allow a Passenger to filter search results by operator and sort results by departure time or fare (ascending/descending).
* **FR-039:** The system shall display an explicit empty-state response when no bookable trips match the submitted search criteria.

### Module 10: Seat Configuration and Availability
* **FR-040:** The system shall allow an Operator Manager to configure a bus's seating layout by defining unique seat labels (e.g., `1A`, `1B`) and grid coordinates (row, column, seat/aisle/driver type).
* **FR-041:** The system shall prevent modification of a bus's seat layout if the bus is assigned to any published trip with active seat holds or confirmed bookings.
* **FR-042:** Upon creating a trip, the system shall initialize a trip-specific seat inventory mirroring the assigned bus's bookable seats, tracking each seat's live state (`AVAILABLE`, `HELD`, `BOOKED`).
* **FR-043:** The system shall display an interactive seat map for a selected trip in the Passenger mobile app distinguishing `AVAILABLE`, `HELD`, and `BOOKED` seats using both visual icons/labels and color.
* **FR-103:** Alongside the visual 2D seat map, the Flutter passenger app shall provide a screen-reader-accessible seat selection mode (linear semantic list grouped by row/position, e.g., *"Row 2, Seat 2A, Window, Available"*) allowing blind users using Android TalkBack to inspect seat states and select seats without spatial guessing.

### Module 11: Temporary Seat Reservation
* **FR-044:** The system shall allow an authenticated Passenger to select between $1$ and $5$ `AVAILABLE` seats (OD-002) on a single trip and request a temporary seat hold.
* **FR-045:** Upon a seat-hold request, the backend shall atomically verify that all requested seats are `AVAILABLE` and transition them to `HELD` for $10$ minutes (OD-001); if any seat is unavailable, the system shall reject the entire request without holding any seats.
* **FR-046:** The Passenger mobile app shall display a live countdown timer reflecting the backend-assigned hold expiration timestamp.
* **FR-047:** When an unpaid seat hold reaches its expiration timestamp, the system shall automatically release the held seats back to `AVAILABLE` and transition the associated pending booking to `EXPIRED`.
* **FR-048:** The system shall allow a Passenger to manually cancel/abandon an active unpaid seat hold before payment, immediately releasing the seats to `AVAILABLE`.
* **FR-105:** The system shall announce critical state changes non-visually—specifically Android TalkBack live-region announcements at $2$ minutes and $30$ seconds remaining on a seat hold countdown, plus distinct audio tones and visual/text cues in the Operator Web Dashboard distinguishing `VALID` from `INVALID` QR scans.

### Module 12: Multi-Passenger Booking
* **FR-049:** While a seat hold is active, the system shall require the Passenger to submit individual traveler details (full name, contact phone number, and optional ID reference) mapped 1-to-1 with each held seat.
* **FR-050:** Before creating a booking, the backend shall verify that the hold is active and owned by the requesting Passenger, the trip has not passed its $1$-hour booking cutoff, and all required traveler fields are valid.
* **FR-051:** The system shall create a single parent booking in `PENDING_PAYMENT` status with a unique booking reference, link all traveler-seat pairs to that booking, and calculate the total payable fare ($\text{trip\_fare} \times \text{seat\_count}$).
* **FR-052:** The system shall allow the owning Passenger to view full booking details, including parent booking reference, trip metadata, booking status, payment status, total amount, and every linked traveler and seat assignment.

### Module 13: Online Payment
* **FR-053:** The system shall allow a Passenger to initiate online payment for a `PENDING_PAYMENT` booking whose seat hold has not expired.
* **FR-054:** Upon payment initiation, the backend shall create a `PENDING` payment transaction record with a unique merchant reference, request a hosted checkout session from **Chapa (Sandbox)** (OD-006), and return the checkout URL/parameters to the mobile app.
* **FR-055:** The mobile app shall hand off payment entry to the external payment gateway interface without capturing or storing payment card numbers, CVVs, or mobile-money PINs.
* **FR-056:** If a payment attempt transitions to `FAILED` while the booking's seat hold remains valid, the system shall allow the Passenger to initiate a new payment attempt linked to the same booking.

### Module 14: Payment Verification
* **FR-057:** The backend shall expose a webhook endpoint to receive asynchronous payment status notifications from Chapa and verify the cryptographic webhook signature before processing.
* **FR-058:** Before confirming any payment, the backend shall perform a server-to-server verification inquiry against the Chapa API to confirm transaction status, paid amount, currency (`ETB`), and merchant reference.
* **FR-059:** The backend shall handle duplicate webhooks or verification callbacks idempotently using the unique merchant/gateway reference so a transaction is processed at most once.
* **FR-060:** When payment verification succeeds while the associated seat hold is valid (or seats remain exclusively locked to the booking), the backend shall atomically transition payment status to `SUCCESSFUL`, booking status to `CONFIRMED`, and seat statuses to `BOOKED`.
* **FR-061:** When payment verification succeeds *after* the seat hold has expired and one or more seats are no longer available, the backend shall mark the payment as `RECONCILIATION_REQUIRED`, leave the booking `EXPIRED`, queue a full refund workflow, and alert both the Passenger and System Administrator.

### Module 15: Individual Electronic Ticket Generation
* **FR-062:** Immediately upon transitioning a booking to `CONFIRMED`, the system shall generate one individual electronic ticket in `ACTIVE` status for each traveler-seat pair in the booking.
* **FR-063:** The system shall assign each electronic ticket a globally unique ticket identifier linked permanently to its parent booking reference, trip ID, operator ID, seat label, and traveler full name.
* **FR-064:** The Passenger mobile app shall display all individual electronic tickets associated with a confirmed booking, allowing the Passenger to swipe or select between travelers' tickets.
* **FR-065:** The Passenger mobile app shall cache confirmed electronic tickets and their QR payloads locally so passengers can view and present tickets without internet access at the bus terminal.
* **FR-104:** The Flutter passenger app shall expose complete electronic ticket details (traveler name, route, departure time, seat label, ticket status, and character-by-character readable Ticket ID) to Android TalkBack and provide a high-brightness full-screen QR presentation mode so a blind passenger can easily orient their screen for staff scanning.

### Module 16: QR Code Generation and Validation
* **FR-066:** For every generated electronic ticket, the backend shall produce a unique, compact QR payload digitally signed with the platform's asymmetric private key (Ed25519) containing ticket ID, trip ID, operator ID, seat label, and issuance metadata.
* **FR-067:** The Passenger mobile app shall render each ticket's signed payload as a scannable QR code alongside its human-readable unique ticket identifier.
* **FR-068:** During verification, the system shall validate the QR code by verifying its cryptographic signature, confirming the ticket belongs to the selected trip and operator, and checking that its status is `ACTIVE`.
* **FR-069:** The Operator Web Dashboard shall provide a manual ticket-identifier input fallback for authorized staff when physical screen damage or lighting prevents camera QR scanning.

### Module 17: Online Ticket Verification
* **FR-070:** The Operator Web Dashboard shall allow authorized Operator Staff (or Operator Manager) to select an assigned active trip and activate the browser camera QR scanner.
* **FR-071:** When online, scanning a valid `ACTIVE` ticket for the selected trip shall transmit a verification request to the backend, atomically transition the ticket to `USED`, and record the verification log (`ONLINE`, verifier ID, timestamp).
* **FR-072:** The dashboard shall display an immediate visual, textual, and audio result showing either `VALID` (with traveler name and seat label) or `INVALID` with a specific rejection code (`ALREADY_USED`, `CANCELLED`, `EXPIRED`, `WRONG_TRIP`, `WRONG_OPERATOR`, `INVALID_SIGNATURE`, `NOT_FOUND`).
* **FR-073:** The system shall reject any attempt to validate a ticket whose status is already `USED`, `CANCELLED`, or `EXPIRED`, displaying the original verification timestamp if `ALREADY_USED`.

### Module 18: Offline Ticket Verification
* **FR-074:** When no internet connectivity is available, the Operator Web Dashboard shall allow authorized Operator Staff to scan QR codes against previously synchronized local trip manifests using the cached public verification key.
* **FR-075:** The offline verification engine shall validate the cryptographic signature, trip/operator binding, synchronized ticket status, and local device scan history, displaying `VALID_OFFLINE` (with traveler name and seat) or `INVALID` (`ALREADY_SCANNED_LOCALLY`, `CANCELLED_AT_SYNC`, `WRONG_TRIP`, `INVALID_SIGNATURE`, `UNSYNCHRONIZED_TICKET`).
* **FR-076:** The dashboard shall persist every offline verification attempt (both valid and rejected scans) to local IndexedDB storage with ticket ID, staff ID, device ID, local UTC timestamp, outcome, and `PENDING_SYNC` status.
* **FR-077:** The dashboard shall display a persistent indicator of unsynchronized record count and warn/require explicit confirmation before allowing staff logout or local cache clearing while `PENDING_SYNC` records exist.

### Module 19: Offline Synchronization
* **FR-078:** Prior to going offline, the system shall allow authorized Operator Staff to download a scoped offline verification package for assigned trips containing trip details, active/cancelled ticket IDs, traveler names, seat labels, and the verification public key.
* **FR-079:** Upon restoration of internet connectivity, the Operator Web Dashboard shall automatically upload `PENDING_SYNC` offline verification logs in idempotent batches to the backend (and provide a manual "Sync Now" trigger).
* **FR-080:** For each uploaded valid offline scan where the central ticket is still `ACTIVE`, the backend shall transition the ticket to `USED`, store the verification audit record with original offline timestamp and sync timestamp, and return `SYNCED`.
* **FR-081:** When an uploaded offline scan conflicts with central state—specifically if the ticket was already marked `USED` by another device (`DUPLICATE_CONFLICT`) or was cancelled centrally after the manifest was downloaded (`CANCELLED_CONFLICT`)—the backend shall preserve both records without silently overwriting state and flag a synchronization conflict.
* **FR-082:** The Operator Web Dashboard shall provide Operator Managers with a Conflict Reconciliation screen to inspect flagged conflicts (device IDs, staff IDs, timestamps) and record a resolution outcome under the First-Timestamp-Wins + Mandatory Manager Review policy (OD-008).

### Module 20: Booking Cancellation and Refunds
* **FR-083:** The system shall allow an authenticated Passenger to request **full-booking cancellation** (OD-009) of their `CONFIRMED` booking prior to the $24$-hour cancellation deadline (OD-004).
* **FR-084:** Upon validating cancellation eligibility (deadline not passed and no ticket in the booking already `USED`), the backend shall atomically transition the booking and all its tickets to `CANCELLED` and release associated seats to `AVAILABLE` if the trip has not departed.
* **FR-085:** The system shall compute the eligible refund amount according to the approved tiered refund schedule (OD-005: $100\%$ if $\ge 48\text{h}$, $80\%$ if $24$–$48\text{h}$, $0\%$ if $< 24\text{h}$; $100\%$ for operator trip cancellation), create a `PENDING` refund record linked to the original `SUCCESSFUL` payment, and initiate refund disbursement via Chapa or administrative disbursement queue.
* **FR-086:** Upon receiving verified confirmation of refund completion, the backend shall update the refund record to `COMPLETED` and transition the parent payment status to `REFUNDED` or `PARTIALLY_REFUNDED`.

### Module 21: Notifications
* **FR-087:** The system shall generate passenger notifications in the passenger's preferred language (`en` or `am`) for: booking confirmed, payment failed or flagged for reconciliation, trip rescheduled, trip cancelled, and booking cancellation/refund completed.
* **FR-088:** The system shall dispatch notifications via mobile push notifications (FCM) and **Email (SMTP/transactional email sandbox)** (OD-010).
* **FR-089:** The system shall dispatch notifications asynchronously via a decoupled job/event pipeline so external notification provider outages never roll back booking, payment, or cancellation transactions.
* **FR-090:** The system shall record delivery status (`QUEUED`, `SENT`, `FAILED`) for every notification and perform up to $3$ automated retries with exponential backoff on transient failures.

### Module 22: Reporting
* **FR-091:** The system shall allow an Operator Manager to generate operational reports filtered by date range, route, and trip covering total bookings, confirmed vs. cancelled counts, gross/refunded/net revenue (ETB), and seat occupancy rate (%) strictly for their operator.
* **FR-092:** The system shall allow an Operator Manager to export trip passenger manifests and operational reports in CSV and PDF formats.
* **FR-093:** The system shall allow a System Administrator to generate platform-wide reports filtered by date range and operator showing total bookings, gross transaction volume (ETB), active operators, and cancellation/refund rates.
* **FR-094:** The system shall compute all financial report totals exclusively from immutable payment and refund transaction records, explicitly separating gross confirmed revenue, refunded amounts, and net revenue.

### Module 23: System Administration
* **FR-095:** The Administrator Web Dashboard shall provide a platform overview displaying counts of pending operator approvals, active operators, scheduled daily trips, payment statuses, and unresolved reconciliation or sync alerts.
* **FR-096:** The system shall allow a System Administrator to search and inspect cross-operator payment and refund transactions (including `RECONCILIATION_REQUIRED` items) in read-only mode except for authorized reconciliation status resolution.
* **FR-097:** The system shall allow a System Administrator to view and update configurable platform policy parameters (seat hold duration, maximum passengers per booking, booking cutoff, cancellation deadline).
* **FR-098:** The system shall allow a System Administrator to create, update, and deactivate other System Administrator accounts.

### Module 24: Audit Logging
* **FR-099:** The system shall automatically record immutable audit log entries for all critical actions: failed login bursts, role/permission changes, operator approvals/rejections/suspensions, trip cancellations, platform policy edits, refund approvals/completions, and offline sync conflict resolutions.
* **FR-100:** Each audit log entry shall store `actor_id`, `actor_role`, `operator_id` (nullable), `action_type`, `target_entity_type`, `target_entity_id`, `timestamp_utc`, `ip_address`, and structured non-sensitive change metadata.
* **FR-101:** The system shall allow a System Administrator to search and filter audit logs by date range, actor, operator, and action type.
* **FR-102:** The system shall enforce append-only immutability on audit logs, exposing no API endpoint to update or delete audit entries.

---

## 4. Non-Functional Requirements

### 4.1 Security
* **NFR-001 (Password Storage):** User passwords shall be hashed using Argon2id (or bcrypt with minimum cost factor $12$) with per-user cryptographic salts; plaintext passwords shall never be stored or logged.
* **NFR-002 (Authentication & Authorization):** Protected APIs shall enforce JWT bearer authentication (access token TTL $\le 15$ minutes, refresh token rotation with server-side revocation) and tenant-scoped RBAC guards across $100\%$ of non-public endpoints.
* **NFR-003 (Transport Security):** All client-server and server-gateway communications in staging and production environments shall enforce HTTPS using TLS 1.2 or higher.
* **NFR-004 (Tamper-Evident QR Tickets):** QR ticket payloads shall be signed using asymmetric cryptography (Ed25519 or ECDSA P-256). Private signing keys shall reside strictly on the backend; offline web dashboards shall receive only public verification keys.
* **NFR-005 (API Hardening):** The backend shall mitigate OWASP API Security Top 10 risks via strict DTO validation, parameterized PostgreSQL queries, strict CORS origin allowlists, and rate limiting (e.g., $\le 10$ login attempts per minute per IP/account).
* **NFR-006 (Payment Credential Exclusion):** The system shall never persist raw card numbers, CVVs, or mobile-money PINs in application databases, browser storage, or log files.

### 4.2 Performance
* **NFR-007 (Standard API Latency):** Under simulated academic pilot load ($50$ concurrent virtual users), 95th percentile (p95) response time for standard CRUD API requests shall be $\le 1.5$ seconds.
* **NFR-008 (Search & Seat Map Latency):** Trip search and seat-map retrieval shall achieve p95 response time $\le 2.5$ seconds against a test dataset of at least $10,000$ scheduled trips under $50$ concurrent requests.
* **NFR-009 (Verification Latency):** Online QR ticket verification shall achieve p95 backend response time $\le 1.0$ second; offline local QR validation in the browser shall complete in $\le 300$ milliseconds.
* **NFR-010 (Hold Release Timeliness):** Expired temporary seat holds shall become `AVAILABLE` for new reservations within $\le 60$ seconds of expiration (and checked immediately on seat-lock attempt).

### 4.3 Reliability
* **NFR-011 (Graceful External Failure Handling):** Outages of external notification providers shall result in $0\%$ failure rate for booking confirmation, payment verification, or cancellation APIs.
* **NFR-012 (Idempotency):** Replaying identical payment webhook payloads or offline sync batches up to $10$ consecutive times shall produce zero duplicate bookings, tickets, refunds, or verification records.
* **NFR-013 (Backup & Recovery):** The deployment PostgreSQL database shall support automated daily logical backups (`pg_dump`) verified via a documented restore test prior to final project defense.

### 4.4 Availability
* **NFR-014 (Service Availability):** The hosted academic pilot deployment shall target $\ge 99.0\%$ uptime during scheduled evaluation and demonstration windows, excluding planned maintenance announced $\ge 24$ hours ahead.
* **NFR-015 (Offline Verification Continuity):** Once a trip manifest is synchronized, the Operator Web Dashboard QR verification module shall remain $100\%$ operational for that trip during complete backend or internet outages.

### 4.5 Usability
* **NFR-016 (Booking Task Efficiency):** In structured usability testing with $\ge 5$ representative users, $\ge 85\%$ of first-time passengers shall complete trip search, multi-seat selection, traveler entry, and payment initiation in $\le 4$ minutes without facilitator intervention.
* **NFR-017 (Actionable Error Feedback):** $100\%$ of user-facing validation and API errors shall render clear, human-readable messages in the active language (`en`/`am`), hiding raw stack traces and internal database errors.
* **NFR-018 (Ethiopian Localization & Bilingual Rendering):** All currency amounts shall display in Ethiopian Birr (`ETB`), timestamps shall display in East Africa Time (`EAT, UTC+3`) while stored in UTC, and all Flutter/web interfaces shall render Ethiopic script (Amharic UTF-8 with an embedded fallback font such as *Noto Sans Ethiopic*) cleanly across Android devices without missing-glyph boxes.

### 4.6 Maintainability
* **NFR-019 (Modular Codebase):** The NestJS backend shall follow domain-driven feature modularity with TypeScript `strict: true`, automated linting (ESLint), formatting (Prettier), and Git feature-branch version control.
* **NFR-020 (API Documentation):** $100\%$ of REST endpoints, DTO schemas, error codes, and authentication requirements shall be documented using auto-generated OpenAPI 3.0 (Swagger).
* **NFR-021 (Automated Test Coverage):** Automated unit and integration tests shall cover $\ge 80\%$ of lines across critical core modules (seat locking, booking lifecycle, payment verification, QR signing/validation, and offline sync conflict detection).

### 4.7 Scalability
* **NFR-022 (Multi-Operator Growth):** Logical tenant isolation shall support onboarding $\ge 100$ independent bus operators without database schema redesign or per-operator server deployments.
* **NFR-023 (Stateless API Tier):** The NestJS backend shall store zero user session state in local process memory so multiple API instances can run behind a load balancer without sticky sessions.

### 4.8 Compatibility
* **NFR-024 (Mobile Compatibility):** The Flutter passenger application shall operate reliably on Android devices running **Android 8.0 (API 26)** or higher across screen widths from `360dp` to `600dp`.
* **NFR-025 (Web Browser Compatibility):** Operator and Administrator web dashboards shall function cleanly on the latest two major versions of Google Chrome, Mozilla Firefox, and Microsoft Edge across desktop ($\ge 1280\text{px}$) and tablet/mobile ($\ge 375\text{px}$) viewports.
* **NFR-026 (Camera API Compatibility):** The Operator Web Dashboard QR scanner shall use standard HTTPS WebRTC (`navigator.mediaDevices.getUserMedia`) camera access without native browser plugins.

### 4.9 Data Integrity
* **NFR-027 (Zero Double-Booking Concurrency Guarantee):** Seat holding and booking confirmation shall execute inside ACID PostgreSQL transactions using row-level locking (`SELECT ... FOR UPDATE`) and unique constraints; an automated concurrency test firing $100$ simultaneous booking requests for the same seat shall result in exactly $1$ success and $99$ rejections.
* **NFR-028 (Financial & Referential Integrity):** Relational foreign keys and soft-delete/status-transition patterns shall prevent silent deletion of historical bookings, payments, refunds, tickets, or audit logs.
* **NFR-029 (Decoupled State Machines):** Booking status, Payment status, Ticket status, and Offline Verification Sync status shall be stored and transitioned as independent state domains.

### 4.10 Offline Synchronization
* **NFR-030 (Durable Local Persistence):** The Operator Web Dashboard shall implement PWA Service Worker asset caching and IndexedDB storage so synchronized manifests and `PENDING_SYNC` scan logs survive page refreshes, offline periods, and device restarts.
* **NFR-031 (Non-Destructive Conflict Handling):** Offline synchronization shall never silently overwrite an existing `USED` or `CANCELLED` central ticket record; $100\%$ of cross-device duplicates or post-sync cancellations shall be logged as reviewable conflict records.

### 4.11 Privacy
* **NFR-032 (PII Access Minimization & Masking):** Passenger PII (phone numbers, email addresses, ID numbers) shall be accessible only to authorized roles (owning passenger, owning operator for booked trips, and system administrators) and masked in server logs and lock-screen push notifications.
* **NFR-033 (Offline Cache Minimization & Retention):** Offline staff packages shall contain only boarding-essential attributes (ticket ID, traveler full name, seat label, ticket status, public key)—excluding passenger emails, payment data, and full phone numbers—and shall auto-purge from browser storage once all local logs are `SYNCED` and $24$ hours have elapsed post-departure.

### 4.12 Accessibility
* **NFR-034 (Mobile Screen Reader Support):** $100\%$ of interactive controls, form fields, error messages, seat items, and booking statuses in the Flutter Android app shall include descriptive `Semantics` labels, roles, and hints in the active language (`en` or `am`) so end-to-end trip search, booking, and ticket retrieval can be completed using **Android TalkBack** alone.
* **NFR-035 (Web Dashboard Accessibility):** The Operator and Administrator web dashboards shall conform to **WCAG 2.1 Level AA** fundamentals: full keyboard navigation (`Tab`/focus order), semantic HTML landmarks, ARIA labels for icon buttons and scanner results, and proper form error associations.
* **NFR-036 (Color Independence & Contrast):** Seat availability (`AVAILABLE`, `HELD`, `BOOKED`), booking statuses, and scan outcomes shall never rely on color alone; they shall combine text/icons/patterns with minimum contrast ratios of **$4.5:1$** for normal text and **$3:1$** for large text and UI components.
* **NFR-037 (Dynamic Font Scaling & Touch Targets):** The Flutter mobile UI shall support Android system font scaling up to **$200\%$** without text truncation or overlapping controls, and all interactive touch targets shall measure at least **$48\text{dp} \times 48\text{dp}$**.

---

## 5. External Interface Requirements

* **Passenger Mobile UI (Flutter Android):** Bilingual (`en`/`am`) authentication, home trip search, filterable trip results, visual + TalkBack-accessible seat selection with hold countdown, multi-passenger form, Chapa hosted checkout WebView/redirect, booking history, individual swipeable e-tickets with offline high-brightness QR display, cancellation modal, and notification inbox.
* **Operator Web Dashboard:** Keyboard/WCAG-accessible login, operational KPI summary, bus & seat-map builder, direct route manager, trip scheduler, live passenger manifest, staff management & trip assignment, online/offline camera QR scanner with audio cues + manual ticket lookup, offline sync status & conflict reconciliation view, and CSV/PDF reports.
* **Administrator Web Dashboard:** Platform KPI overview, operator onboarding queue, operator & passenger directories, bilingual location manager, system policy settings, cross-operator payment/reconciliation monitor, platform reports, and searchable audit log viewer.
* **External Service Interfaces:** Chapa Payment Gateway REST API + signed webhooks (Sandbox); Firebase Cloud Messaging (FCM) for push notifications; transactional Email (SMTP/sandbox) gateway.

---

## 6. High-Level Domain Entities

*(Conceptual entities only; physical database schema deferred to the Design Phase.)*

`User`, `PassengerProfile`, `Operator`, `OperatorStaff`, `StaffTripAssignment`, `Location`, `DirectRoute`, `Bus`, `BusSeatTemplate`, `Trip`, `TripSeatInventory`, `Booking`, `BookingPassenger`, `PaymentTransaction`, `RefundTransaction`, `ElectronicTicket`, `TicketVerificationLog`, `SyncConflictRecord`, `NotificationRecord`, `PlatformPolicyConfig`, and `AuditLog`.