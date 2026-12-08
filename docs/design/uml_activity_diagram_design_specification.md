# BusTicket Ethiopia — UML Activity Diagram Design Specification

**Document ID:** BTE-ADD-1.0  
**Project:** BusTicket Ethiopia — Online Intercity Bus Ticketing and Management System  
**Authoritative Baseline:** BTE-SRS-1.1 (`FR-001`–`FR-107`, `NFR-001`–`NFR-037`), BTE-BRS-1.1 (`BR-001`–`BR-074`), BTE-RTM-1.1, BTE-ODAR-1.1 (`CD-01`–`CD-08`, `ASM-01`–`ASM-07`, `OD-001`–`OD-010`), and BTE-UCM-1.0 (`UC-01`–`UC-42`).  
**Modeling Scope:** Business process and operational workflow modeling using UML 2.5 Activity Diagram notation (PlantUML beta syntax). Physical database schemas and implementation code are intentionally excluded.

---

## Diagram A (`AD-01`): Passenger Registration and Authentication

### 1. Diagram Title
**AD-01: Passenger Registration, Verification, Authentication, and Session Termination Workflow**

### 2. Purpose
Models the end-to-end passenger identity lifecycle from initial self-registration and account verification through credential authentication, rate-limit protection, short-lived JWT access/refresh token issuance, and server-side token revocation upon logout.

### 3. Relevant Actors and Swimlanes
* **Actors:** Guest / Passenger (Primary), Email Notification Service (Supporting)
* **Swimlanes:** `Passenger`, `Flutter App`, `Backend`, `Database`, `Notification Service`

### 4. Preconditions
* The Flutter Android application (API 26+) is installed and connected to the internet.
* For registration, the user does not yet possess an account with the submitted email address or phone number.
* For login and logout, an active, verified passenger account exists.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD01_Passenger_Registration_Authentication
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-01: Passenger Registration and Authentication

|Passenger|
start
if (Has Existing Account?) then ([New Passenger])
  :Enter full name, email/phone,\npassword, and preferred language (EN/AM);
  |Flutter App|
  :Perform client-side format validation\nand submit registration request;
  |Backend|
  :Validate input DTO and password policy;
  if (Input Valid?) then ([Invalid Input])
    |Flutter App|
    :Display localized field validation errors;
    stop
  else ([Valid Input])
    |Database|
    :Check email/phone uniqueness;
    |Backend|
    if (Identifier Unique?) then ([Duplicate Exists])
      |Flutter App|
      :Display 409 Conflict error\n(Account already registered);
      stop
    else ([Unique])
      |Backend|
      :Hash password (Argon2id/bcrypt)\nand generate time-limited verification code;
      |Database|
      :Persist unverified PASSENGER account\nand hashed verification code;
      |Backend|
      fork
        |Notification Service|
        :Dispatch verification code\nvia Email asynchronously;
      fork again
        |Flutter App|
        :Prompt Passenger to enter\naccount verification code;
      end fork
      |Passenger|
      :Submit verification code;
      |Backend|
      :Verify code match and expiration;
      if (Code Valid & Unexpired?) then ([Invalid / Expired])
        |Flutter App|
        :Display error and allow code resend;
        stop
      else ([Verified])
        |Database|
        :Mark account VERIFIED and ACTIVE;
      endif
    endif
  endif
else ([Registered Passenger])
endif

|Passenger|
:Enter email/phone and password to log in;
|Flutter App|
:Submit login credentials over HTTPS;
|Backend|
:Check IP/account rate limit\n(<= 10 attempts/min);
if (Within Rate Limit?) then ([Rate Limit Exceeded])
  |Database|
  :Append failed-login burst to AuditLog;
  |Flutter App|
  :Display 429 Too Many Requests error;
  stop
else ([Within Limit])
  |Database|
  :Retrieve user record and account status;
  |Backend|
  :Verify password hash and\nconfirm account is ACTIVE & VERIFIED;
  if (Authentication Valid?) then ([Authentication Failed])
    |Flutter App|
    :Display generic 401/403 login error\nwithout exposing which field failed;
    stop
  else ([Authentication Succeeded])
    |Backend|
    :Issue short-lived JWT access token (<= 15m)\nand rotated refresh token;
    |Database|
    :Store hashed refresh token session;
    |Flutter App|
    :Store tokens securely and open\nauthenticated Passenger home screen;
  endif
endif

|Passenger|
:Perform authenticated actions\nuntil selecting Log Out;
|Flutter App|
:Send logout request with refresh token;
|Backend|
:Validate session and revoke refresh token;
|Database|
:Mark refresh token REVOKED;
|Flutter App|
:Clear local session tokens\nand return to login screen;
stop
@enduml
```

### 6. Explanation of Major Decisions
* **`Has Existing Account?` (`[New Passenger]` / `[Registered Passenger]`):** Routes unregistered guests through validation, uniqueness checking, password hashing, and verification before entering the shared authentication flow.
* **`Within Rate Limit?` (`[Rate Limit Exceeded]` / `[Within Limit]`):** Enforces `NFR-005` brute-force protection ($\le 10$ login attempts/minute) and triggers immutable security audit logging (`FR-099`) on abusive bursts.
* **`Authentication Valid?` (`[Authentication Failed]` / `[Authentication Succeeded]`):** Evaluates both cryptographic hash match and account status (`ACTIVE`, `VERIFIED`, not `SUSPENDED`) before issuing scoped tokens.

### 7. Alternative and Exception Paths
* **Duplicate Email or Phone:** Rejected with HTTP `409 Conflict` to preserve `BR-001` global identifier uniqueness.
* **Suspended Account Login Attempt:** Blocked with HTTP `403 Forbidden` even when the password hash matches (`FR-009`).
* **Expired Verification Code:** Rejected with HTTP `400`; passenger can trigger a fresh single-use code without re-registering.
* **Token Refresh & Password Recovery:** Handled as extensions of active sessions (`FR-002`, `FR-004`) using the same server-tracked refresh revocation mechanism.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-001`, `FR-002`, `FR-003`, `FR-006`, `FR-099`, `FR-106`
* **Business Rules:** `BR-001`, `BR-002`, `BR-003`, `BR-073`, `BR-074`

---

## Diagram B (`AD-02`): Trip Search

### 1. Diagram Title
**AD-02: Direct Intercity Trip Search, Filtering, and Availability Discovery Workflow**

### 2. Purpose
Details how Guests and Passengers search direct point-to-point Ethiopian bus trips using standardized bilingual locations, validating search criteria, enforcing operator approval and the $1$-hour booking cutoff, computing live seat availability, and handling empty result sets.

### 3. Relevant Actors and Swimlanes
* **Actors:** Passenger or Guest (Primary)
* **Swimlanes:** `Passenger`, `Flutter App`, `Backend`, `Database`

### 4. Preconditions
* Active standardized bilingual Ethiopian locations (`name_en`, `name_am`) exist in the database.
* Mobile device has internet access.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD02_Trip_Search
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-02: Direct Intercity Trip Search

|Passenger|
start
:Open Trip Search screen in Flutter App;
|Flutter App|
:Request active standardized locations\nin active language (EN / AM);
|Backend|
:Fetch ACTIVE locations;
|Database|
:Query active bilingual locations;
|Flutter App|
:Populate origin and destination selectors\nwith English/Amharic display names;

|Passenger|
:Select origin location, destination location,\nand travel date (EAT);
|Flutter App|
:Submit search criteria;
|Backend|
:Validate search criteria\n(Origin != Destination, Date >= Today EAT,\nlocations ACTIVE);
if (Search Criteria Valid?) then ([Invalid Criteria])
  |Flutter App|
  :Display localized validation message\n(e.g., Origin and destination must differ);
  stop
else ([Valid Criteria])
  |Database|
  :Query direct trips where:\n- route matches (origin, destination)\n- date matches travel_date_EAT\n- trip status = PUBLISHED\n- operator status = APPROVED\n- departure_time - 1h > now();
  :Calculate live AVAILABLE seat count\n(excluding active HELD and BOOKED seats);
  |Backend|
  :Assemble trip summaries\n(operator, bus class, times in EAT,\nflat ETB fare, available seats);
  if (Matching Trips Found?) then ([No Trips Found])
    |Flutter App|
    :Display localized empty-state message\nwith option to change date or route;
    stop
  else ([Trips Found])
    |Flutter App|
    :Render matching trips with TalkBack\nSemantics labels and non-color indicators;
    |Passenger|
    if (Apply Filter or Sort?) then ([Yes])
      :Filter by operator or sort by\ndeparture time / ETB fare;
      |Flutter App|
      :Re-order or filter displayed trips;
    else ([No])
    endif
    |Passenger|
    :Select desired trip with\nAVAILABLE seats > 0;
    |Flutter App|
    :Navigate to Live Seat Availability\n(Proceed to AD-03);
    stop
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Search Criteria Valid?` (`[Invalid Criteria]` / `[Valid Criteria]`):** Enforces `BR-014` ($\text{origin} \neq \text{destination}$) and prevents searches for past travel dates or deactivated terminals.
* **`Matching Trips Found?` (`[No Trips Found]` / `[Trips Found]`):** Separates empty search results (`FR-039`, HTTP `200` with explicit empty-state UI) from displayable trip listings.
* **`Apply Filter or Sort?`:** Models optional refinement by operator, departure time, or fare (`FR-038`) prior to selecting a trip.

### 7. Alternative and Exception Paths
* **Suspended Operator or Past Booking Cutoff:** Automatically excluded at the query layer (`BR-008`, `BR-022`, `OD-003`) so unbookable trips never mislead passengers.
* **Sold-Out Published Trips:** Trips with `AVAILABLE` $= 0$ are marked "Sold Out" using text and iconography (never color alone, `NFR-036`) and block seat selection.
* **Network Failure During Search:** App presents a retryable localized error without losing the passenger's selected origin, destination, and date.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-025`, `FR-036`, `FR-037`, `FR-038`, `FR-039`, `FR-106`, `FR-107`
* **Business Rules:** `BR-008`, `BR-009`, `BR-013`, `BR-014`, `BR-021`, `BR-022`, `BR-074`

---

## Diagram C (`AD-03`): Multi-Passenger Booking

### 1. Diagram Title
**AD-03: Multi-Passenger Atomic Seat Hold and Booking Creation Workflow**

### 2. Purpose
Represents the concurrency-critical booking process: live seat inspection (including screen-reader list mode for blind users), atomic all-or-nothing backend seat locking for $1$–$5$ passengers, $10$-minute countdown enforcement, individual traveler data capture, and parent booking creation in `PENDING_PAYMENT` status.

### 3. Relevant Actors and Swimlanes
* **Actors:** Passenger (Primary)
* **Swimlanes:** `Passenger`, `Flutter App`, `Backend`, `Database`

### 4. Preconditions
* Passenger is authenticated (`AD-01`) and has selected a `PUBLISHED` trip (`AD-02`).
* Current time is earlier than $\text{departure\_time} - 1\text{ hour}$ (`OD-003`).

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD03_Multi_Passenger_Booking
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-03: Multi-Passenger Seat Hold and Booking Creation

|Passenger|
start
:Select published trip;
|Flutter App|
:Request live trip seat inventory;
|Backend|
:Release stale expired holds on trip\nand fetch seat map;
|Database|
:Query TripSeatInventory states\n(AVAILABLE, HELD, BOOKED);
|Flutter App|
:Display interactive 2D seat layout\nor TalkBack linear semantic seat list;

|Passenger|
:Select 1 to 5 AVAILABLE seats\nand request temporary hold;
|Backend|
:Validate seat count (1..5), operator APPROVED,\nand booking cutoff (departure - 1h > now);
if (Within Booking Cutoff & Valid Count?) then ([Cutoff Passed / Invalid Count])
  |Flutter App|
  :Display policy rejection error\n(Booking closed or max 5 seats exceeded);
  stop
else ([Valid Request])
  |Database|
  :BEGIN ACID Transaction\nSELECT requested seats FOR UPDATE;
  :Check if ALL requested seats\nare currently AVAILABLE;
  if (All Requested Seats Free?) then ([Seats Unavailable])
    :ROLLBACK Transaction\n(Zero partial seats held);
    |Flutter App|
    :Display 409 Conflict with unavailable\nseat labels and refresh seat map;
    stop
  else ([Seats Available])
    :Atomically set all requested seats to HELD\nwith hold_expires_at = now() + 10 min;
    :COMMIT Transaction;
    |Backend|
    :Return hold_id and expires_at timestamp;
    fork
      |Flutter App|
      :Start synchronized 10-min countdown timer\n(TalkBack alerts at 2m and 30s remaining);
    fork again
      |Passenger|
      :Enter individual traveler details\n(full name, phone, optional ID)\nmapped 1-to-1 per held seat;
    end fork
    if (Passenger Cancels Before Submitting?) then ([Manual Hold Release])
      |Backend|
      :Validate hold ownership;
      |Database|
      :Release held seats back to AVAILABLE;
      |Flutter App|
      :Return to seat selection;
      stop
    else ([Submit Traveler Details])
      |Backend|
      :Verify hold ownership, active cutoff,\nand expiration timestamp;
      if (Hold Still Active?) then ([Hold Expired])
        |Database|
        :Ensure seats released to AVAILABLE;
        |Flutter App|
        :Lock checkout and notify Passenger\nthat 10-minute seat hold expired;
        stop
      else ([Hold Active])
        |Backend|
        :Validate all traveler fields\n(required name/phone, 1-to-1 seat mapping);
        if (Traveler Info Valid?) then ([Invalid Traveler Info])
          |Flutter App|
          :Highlight specific invalid seat form\nfields while hold timer continues;
          stop
        else ([Valid Traveler Info])
          |Backend|
          :Calculate total_fare = unit_fare x seat_count\nand generate unique booking_reference;
          |Database|
          :Create parent Booking (PENDING_PAYMENT)\nand link all BookingPassenger records;
          |Flutter App|
          :Display booking summary, total ETB,\nand remaining countdown timer;
          :Proceed to Online Payment (AD-04);
          stop
        endif
      endif
    endif
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Within Booking Cutoff & Valid Count?`:** Enforces `OD-002` ($1$–$5$ seats per booking) and `OD-003` ($1$-hour pre-departure cutoff) on the backend regardless of client UI state.
* **`All Requested Seats Free?` (`[Seats Available]` / `[Seats Unavailable]`):** Enforces `BR-026`, `BR-030`, and `BR-032` inside a PostgreSQL row-locked transaction (`SELECT ... FOR UPDATE`). If $1$ of $3$ seats is taken concurrently, the entire hold rolls back cleanly with zero partial holds.
* **`Hold Still Active?` (`[Hold Expired]` / `[Hold Active]`):** Prevents creating a booking against an expired $10$-minute hold (`OD-001`, `BR-029`).
* **`Traveler Info Valid?`:** Enforces `BR-037` requiring valid individual details for every single seat before payment initiation.

### 7. Alternative and Exception Paths
* **Accessible Seat Selection (`FR-103`):** Blind/low-vision passengers toggle to the linear row-grouped semantic list (*"Row 2, Seat 2A, Window, Available"*) rather than the visual 2D grid, invoking the identical backend locking flow.
* **Manual Hold Abandonment (`FR-048`):** Passenger exits checkout early, immediately returning seats to `AVAILABLE` without waiting for the $10$-minute timer.
* **Automatic Scheduled Release (`UC-22`):** If the passenger closes the app mid-form without cancelling, the background scheduler releases the seats within $\le 60$ seconds of `hold_expires_at` (`NFR-010`).

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-042`, `FR-043`, `FR-044`, `FR-045`, `FR-046`, `FR-047`, `FR-048`, `FR-049`, `FR-050`, `FR-051`, `FR-052`, `FR-103`, `FR-105`
* **Business Rules:** `BR-022`, `BR-026`, `BR-027`, `BR-028`, `BR-029`, `BR-030`, `BR-031`, `BR-032`, `BR-034`, `BR-035`, `BR-036`, `BR-037`, `BR-038`, `BR-039`, `BR-040`

---

## Diagram D (`AD-04`): Online Payment

### 1. Diagram Title
**AD-04: Chapa Online Payment Initiation, Backend Verification, and Late-Payment Reconciliation Workflow**

### 2. Purpose
Details secure online payment execution via Chapa Sandbox (`OD-006`), highlighting separate payment and booking lifecycles, webhook signature verification, idempotent duplicate callback handling, authoritative server-to-server verification, and safe handling of late payments arriving after seat-hold expiration.

### 3. Relevant Actors and Swimlanes
* **Actors:** Passenger (Primary), Chapa Payment Gateway (Supporting/Webhook), FCM & Email Service (Supporting)
* **Swimlanes:** `Passenger`, `Flutter App`, `Backend`, `Database`, `Payment Provider`, `Notification Service`

### 4. Preconditions
* A parent booking exists in `PENDING_PAYMENT` status (`AD-03`) owned by the authenticated Passenger.
* The associated $10$-minute seat hold has not expired at initiation time.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD04_Online_Payment
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-04: Online Payment and Backend Verification (Chapa Sandbox)

|Passenger|
start
:Tap Pay Now on booking summary;
|Flutter App|
:Request payment initiation for booking_id;
|Backend|
:Verify booking ownership, PENDING_PAYMENT status,\nand unexpired seat hold;
if (Booking Eligible for Payment?) then ([Hold Expired / Invalid State])
  |Flutter App|
  :Display error and prevent checkout;
  stop
else ([Eligible])
  |Backend|
  :Generate unique merchant reference (tx_ref);
  |Database|
  :Insert PaymentTransaction (status = PENDING);
  |Backend|
  :Request hosted checkout session\n(tx_ref, total_amount, ETB, webhook URL);
  |Payment Provider|
  :Create checkout session and return checkout_url;
  |Flutter App|
  :Redirect Passenger to Chapa hosted UI\n(No card/PIN stored in app);
  |Passenger|
  :Complete or cancel payment in Chapa UI;
  |Payment Provider|
  :Process payment and transmit signed\nwebhook callback to Backend;

  |Backend|
  :Verify webhook cryptographic signature;
  if (Signature Valid?) then ([Invalid Signature])
    |Database|
    :Log unauthorized webhook attempt;
    |Backend|
    :Reject with HTTP 401/403 (No state change);
    stop
  else ([Valid Signature])
    |Database|
    :Load PaymentTransaction by tx_ref;
    |Backend|
    if (Already Finalized?) then ([Duplicate Callback])
      :Return HTTP 200 OK idempotently\n(Zero duplicate processing);
      stop
    else ([First Processing])
      :Perform server-to-server verification call\nto Chapa API using tx_ref;
      |Payment Provider|
      :Return authoritative status,\npaid_amount, and currency;
      |Backend|
      :Validate paid_amount == booking.total_amount\nand currency == ETB;
      if (Verified Gateway Outcome?) then ([Payment Pending])
        |Database|
        :Keep PaymentTransaction as PENDING;
        |Flutter App|
        :Show Verifying Payment status;
        stop
      elseif (Outcome?) then ([Payment Failed])
        |Database|
        :Update PaymentTransaction to FAILED\n(Booking stays PENDING_PAYMENT if hold active);
        fork
          |Notification Service|
          :Send bilingual payment-failed notice;
        fork again
          |Flutter App|
          :Show failure and allow retry\nif seat hold has not expired;
        end fork
        stop
      else ([Payment Successful & Amount Valid])
        |Database|
        :BEGIN ACID Transaction\nLock Booking and TripSeatInventory rows;
        if (Seats Still Held for This Booking?) then ([Hold Expired])
          :Set Payment = RECONCILIATION_REQUIRED\nKeep Booking = EXPIRED\n(Do NOT overwrite new seat owner);
          :Create PENDING 100% RefundTransaction\nand AuditLog alert;
          :COMMIT Transaction;
          fork
            |Notification Service|
            :Notify Passenger & Admin of late\npayment reconciliation and refund;
          fork again
            |Flutter App|
            :Inform Passenger hold expired\nand full refund is queued;
          end fork
          stop
        else ([Hold Valid / Seats Locked])
          :Set Payment = SUCCESSFUL\nSet Booking = CONFIRMED\nSet Seats = BOOKED;
          :COMMIT Transaction;
          |Backend|
          :Trigger Individual E-Ticket Generation (AD-05);
          stop
        endif
      endif
    endif
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Signature Valid?` & `Already Finalized?` (`[Duplicate Callback]`):** Enforces `BR-043` and `BR-045` so forged webhooks are rejected and repeated Chapa webhooks (up to $10\times$ replays, `NFR-012`) never confirm a booking twice.
* **`Verified Gateway Outcome?` (`[Payment Successful]`, `[Payment Failed]`, `[Payment Pending]`):** Keeps payment states strictly independent from booking states (`BR-039`, `BR-046`) and guarantees client redirect alone never confirms a booking (`BR-042`).
* **`Seats Still Held for This Booking?` (`[Hold Expired]` / `[Hold Valid / Seats Locked]`):** Resolves the high-risk late-payment race condition (`FR-061`, `BR-033`, `BR-048`) by flagging `RECONCILIATION_REQUIRED` and queuing a full refund rather than double-allocating a seat already purchased by another passenger.

### 7. Alternative and Exception Paths
* **Amount or Currency Mismatch:** If Chapa reports a paid amount differing from `booking.total_amount` or currency $\neq \text{ETB}$, the backend refuses confirmation, flags `RECONCILIATION_REQUIRED`, and alerts the System Administrator.
* **Payment Retry (`FR-056`):** After a `[Payment Failed]` outcome, if the original $10$-minute seat hold has not expired, the passenger may initiate a fresh payment attempt with a new unique `tx_ref` attached to the same parent booking.
* **Gateway Timeout on Initialization:** Backend marks the uninitialized attempt `FAILED` and returns an actionable retry prompt.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-053`, `FR-054`, `FR-055`, `FR-056`, `FR-057`, `FR-058`, `FR-059`, `FR-060`, `FR-061`, `FR-087`, `FR-088`, `FR-089`
* **Business Rules:** `BR-026`, `BR-033`, `BR-039`, `BR-041`, `BR-042`, `BR-043`, `BR-044`, `BR-045`, `BR-046`, `BR-047`, `BR-048`, `BR-068`, `BR-069`

---

## Diagram E (`AD-05`): Individual E-Ticket Generation

### 1. Diagram Title
**AD-05: Individual Per-Passenger Electronic Ticket Issuance, Asymmetric QR Signing, and Offline Caching Workflow**

### 2. Purpose
Illustrates how a confirmed multi-passenger booking triggers atomic issuance of one individual electronic ticket and one uniquely signed asymmetric QR payload per traveler-seat pair, followed by decoupled notification delivery and local offline ticket caching in the Flutter app.

### 3. Relevant Actors and Swimlanes
* **Actors:** Passenger (Receiving/Presenting), FCM & Email Service (Supporting)
* **Swimlanes:** `Backend`, `Database`, `Notification Service`, `Flutter App`, `Passenger`

### 4. Preconditions
* Payment verification succeeded (`AD-04`) and the parent booking transitioned to `CONFIRMED` with $1$–$5$ linked `BookingPassenger` records.
* Backend asymmetric signing private key (Ed25519 / ECDSA P-256) is securely loaded.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD05_Individual_ETicket_Generation
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-05: Individual E-Ticket Generation and Offline Caching

|Backend|
start
:Receive confirmed booking event\n(booking_id);
|Database|
:Retrieve all linked traveler-seat pairs\n(1 to 5 BookingPassenger rows) and trip details;
|Backend|
:BEGIN Atomic Ticket Issuance Transaction;

repeat
  :Select next traveler-seat pair;
  :Generate globally unique human-readable\nticket_id linked to parent booking;
  :Construct compact QR payload\n(ticket_id, trip_id, operator_id,\nseat_label, issued_at);
  :Sign QR payload using backend asymmetric\nprivate key (Ed25519 / ECDSA P-256);
  |Database|
  :Insert ElectronicTicket record\n(status = ACTIVE, signed_qr_payload);
  |Backend|
repeat while (More Traveler-Seat Pairs Remaining?) is ([Yes])
-> [All Travelers Processed];

|Database|
if (All Tickets Persisted Cleanly?) then ([Persistence Error])
  :ROLLBACK Transaction and raise\noperational alert for atomic retry;
  stop
else ([Committed])
  :COMMIT Transaction;
endif

|Backend|
fork
  |Notification Service|
  :Enqueue asynchronous bilingual confirmation\n(FCM Push + Email in user language);
  if (Notification Delivery Succeeded?) then ([Transient Error])
    :Retry up to 3 times with\nexponential backoff (No booking rollback);
  else ([Delivered])
    :Mark NotificationRecord as SENT;
  endif
fork again
  |Flutter App|
  :Fetch confirmed booking and all\nindividual electronic tickets;
  :Render unique QR code + ticket_id\nfor each traveler card;
  :Cache tickets and signed QR payloads\nin local device storage for offline access;
  |Passenger|
  :Swipe between individual traveler tickets\n(Supports TalkBack readout & Full-Screen QR);
end fork
stop
@enduml
```

### 6. Explanation of Major Decisions
* **`More Traveler-Seat Pairs Remaining?`:** Loops over every traveler-seat pair in the parent booking so a $4$-passenger booking generates exactly $4$ distinct `ACTIVE` tickets with $4$ unique QR codes (`BR-050`, `BR-051`).
* **`All Tickets Persisted Cleanly?`:** Guarantees transactional atomicity so a `CONFIRMED` booking never exists in a half-issued state.
* **`Notification Delivery Succeeded?`:** Shows decoupled asynchronous execution (`BR-069`, `NFR-011`) where FCM/Email failures retry up to $3$ times without rolling back confirmed bookings or tickets.

### 7. Alternative and Exception Paths
* **Single-Passenger Booking:** The loop executes exactly once, producing $1$ individual ticket linked to the parent booking.
* **Offline Terminal Viewing (`FR-065`):** Once cached in the Flutter app, the passenger can open and present every QR ticket at the bus station with zero mobile data connectivity.
* **Blind/Low-Vision Presentation (`FR-104`):** TalkBack reads route, seat, traveler name, status, and character-by-character `ticket_id`, while Full-Screen QR Mode maximizes brightness for scanning.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-062`, `FR-063`, `FR-064`, `FR-065`, `FR-066`, `FR-067`, `FR-087`, `FR-088`, `FR-089`, `FR-090`, `FR-104`
* **Business Rules:** `BR-050`, `BR-051`, `BR-052`, `BR-068`, `BR-069`, `BR-070`, `BR-074`

---

## Diagram F (`AD-06`): Online QR Verification

### 1. Diagram Title
**AD-06: Real-Time Online Passenger QR Ticket Verification Workflow**

### 2. Purpose
Describes how authorized Operator Staff (or Operator Managers) verify passenger e-tickets online via the Operator Web Dashboard's browser camera scanner (or manual Ticket ID fallback), validating cryptographic signatures, tenant/trip bindings, and single-use boarding rules.

### 3. Relevant Actors and Swimlanes
* **Actors:** Operator Staff / Operator Manager (Primary), Passenger (Presents QR)
* **Swimlanes:** `Operator Staff`, `Operator Dashboard`, `Backend`, `Database`

### 4. Preconditions
* Operator Staff account is `ACTIVE` and assigned to the target scheduled trip (`FR-017`).
* Operator Web Dashboard is running over HTTPS with internet connectivity and WebRTC camera permission granted.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD06_Online_QR_Verification
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-06: Online Passenger QR Ticket Verification

|Operator Staff|
start
:Log in to Operator Web Dashboard;
|Backend|
:Authenticate staff token and verify\nACTIVE status + operator_id scope;
|Operator Staff|
:Select assigned active trip for boarding;
|Operator Dashboard|
if (Connectivity Status?) then ([Internet Unavailable])
  :Switch to Offline QR Verification\nWorkflow (AD-07);
  stop
else ([Internet Available])
  :Initialize HTTPS WebRTC camera scanner;
  |Operator Staff|
  if (QR Code Scannable?) then ([Scan QR])
    :Scan passenger ticket QR code;
  else ([Manual Fallback])
    :Enter human-readable ticket_id manually;
  endif
  |Operator Dashboard|
  :Transmit verification payload and\nselected trip_id to Backend;
  |Backend|
  :Confirm staff assignment to trip_id\nand verify asymmetric QR signature;
  if (Signature & Assignment Valid?) then ([Invalid Signature / Unauthorized])
    |Database|
    :Record rejected VerificationLog\n(INVALID_SIGNATURE or UNAUTHORIZED);
    |Operator Dashboard|
    :Display high-contrast INVALID alert\nand play rejection audio tone;
    stop
  else ([Valid Signature])
    |Database|
    :BEGIN ACID Transaction\nSELECT ElectronicTicket FOR UPDATE;
    |Backend|
    if (Ticket Belongs to Operator & Selected Trip?) then ([Wrong Trip / Wrong Operator / Not Found])
      |Database|
      :Record rejected VerificationLog\n(WRONG_TRIP / WRONG_OPERATOR / NOT_FOUND);
      :COMMIT Transaction;
      |Operator Dashboard|
      :Display INVALID with exact rejection code\nand play rejection audio tone;
      stop
    else ([Trip & Operator Match])
      if (Ticket Status == ACTIVE?) then ([Already Used / Cancelled / Expired])
        |Database|
        :Record rejected VerificationLog\n(ALREADY_USED / CANCELLED / EXPIRED);
        :COMMIT Transaction;
        |Operator Dashboard|
        :Display INVALID with reason\n(and original boarding time if ALREADY_USED)\n+ play rejection tone;
        stop
      else ([Ticket ACTIVE])
        |Database|
        :Update ElectronicTicket status\nfrom ACTIVE to USED;
        :Insert TicketVerificationLog\n(mode=ONLINE, outcome=VALID,\nstaff_id, timestamp_utc);
        :COMMIT Transaction;
        |Operator Dashboard|
        :Display high-contrast VALID result\n(traveler name, seat label)\n+ play distinct positive chime;
        stop
      endif
    endif
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Connectivity Status?` (`[Internet Available]` / `[Internet Unavailable]`):** Routes offline terminals cleanly into the pre-synced PWA offline workflow (`AD-07`).
* **`Signature & Assignment Valid?`:** Prevents forged QR payloads (`NFR-004`) and enforces staff trip assignment and operator isolation (`BR-005`, `BR-056`).
* **`Ticket Belongs to Operator & Selected Trip?`:** Rejects valid tickets belonging to a different departure time, route, or bus company (`BR-053`).
* **`Ticket Status == ACTIVE?`:** Enforces strict single-use boarding (`BR-054`) and blocks cancelled/expired tickets (`BR-055`) under row-level database locking to stop concurrent online double-scans.

### 7. Alternative and Exception Paths
* **Manual Ticket ID Fallback (`FR-069`):** If cracked glass, dim brightness, or camera glare blocks QR scanning, staff types the human-readable `ticket_id`; the backend executes identical trip, tenant, and status checks.
* **Deactivated Staff Mid-Shift (`FR-018`):** Refresh revocation and active-status verification deny boarding scans with HTTP `403`.
* **Audio/Contrast Feedback (`FR-105`, `NFR-036`):** Distinct valid/invalid audio tones and icon+text indicators ensure reliable boarding in bright outdoor terminals and accessible operation.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-017`, `FR-018`, `FR-068`, `FR-069`, `FR-070`, `FR-071`, `FR-072`, `FR-073`, `FR-105`
* **Business Rules:** `BR-005`, `BR-053`, `BR-054`, `BR-055`, `BR-056`, `BR-057`

---

## Diagram G (`AD-07`): Offline QR Verification

### 1. Diagram Title
**AD-07: Pre-Departure Manifest Download and Offline Local QR Verification Workflow**

### 2. Purpose
Details how Operator Staff prepare the PWA Operator Web Dashboard prior to losing connectivity, verify previously synchronized tickets locally using the cached public verification key in $\le 300\text{ms}$, prevent same-device duplicate scans, and durably log `PENDING_SYNC` records in browser IndexedDB.

### 3. Relevant Actors and Swimlanes
* **Actors:** Operator Staff (Primary)
* **Swimlanes:** `Operator Staff`, `Operator Dashboard`, `Backend`, `Database`

### 4. Preconditions
* Operator Staff is authenticated in a non-incognito modern PWA browser (`ASM-06`) and assigned to the upcoming trip.
* Staff has internet access **before** departure to download the trip manifest (`BR-059`).

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD07_Offline_QR_Verification
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-07: Offline Manifest Preparation and Local QR Verification

|Operator Staff|
start
:Select assigned upcoming trip while online\nand request Offline Trip Package;
|Backend|
:Verify staff ACTIVE, trip assignment,\nand operator_id isolation;
|Database|
:Query trip metadata and minimized ticket manifest\n(ticket_id, status, traveler name, seat label\n— excluding emails, phones, payment data);
|Backend|
:Bundle manifest, sync_timestamp, and\nplatform asymmetric PUBLIC verification key;
|Operator Dashboard|
:Store package durably in IndexedDB\nand cache PWA scanner assets via Service Worker;
:Display Offline Ready badge with sync timestamp;

:Detect loss of internet connectivity\n[Internet Unavailable];
|Operator Staff|
:Open cached trip scanner and scan QR code\n(or enter ticket_id manually);
|Operator Dashboard|
:Verify QR payload cryptographic signature\nlocally using cached PUBLIC key;
if (Signature & Trip Binding Valid?) then ([Invalid Signature / Wrong Trip])
  :Persist rejected log in IndexedDB\n(PENDING_SYNC);
  :Display INVALID (INVALID_SIGNATURE / WRONG_TRIP)\nand play rejection tone;
  stop
else ([Valid Signature & Trip])
  :Look up ticket_id in IndexedDB\nsynchronized trip manifest;
  if (Ticket Found in Synced Manifest?) then ([Unsynchronized Ticket])
    :Persist rejected log in IndexedDB\n(UNSYNCHRONIZED_TICKET, PENDING_SYNC);
    :Display INVALID — UNSYNCHRONIZED_TICKET\n(Advise online check if possible);
    stop
  else ([Ticket Found])
    if (Synced Status == ACTIVE?) then ([Cancelled / Used at Sync])
      :Persist rejected log in IndexedDB\n(CANCELLED_AT_SYNC / ALREADY_USED);
      :Display INVALID — CANCELLED_AT_SYNC\nand play rejection tone;
      stop
    else ([Synced Status ACTIVE])
      :Check local IndexedDB scan history\nfor this device;
      if (Already Scanned on This Device?) then ([Duplicate Local Scan])
        :Persist rejected attempt in IndexedDB\n(ALREADY_SCANNED_LOCALLY, PENDING_SYNC);
        :Display INVALID — ALREADY_SCANNED_LOCALLY\nand play rejection tone;
        stop
      else ([First Scan on Device])
        :Mark ticket locally scanned and persist\nlog in IndexedDB (log_uuid, device_id,\nstaff_id, utc_timestamp, VALID_OFFLINE,\nstatus = PENDING_SYNC);
        :Increment persistent unsynced badge counter;
        :Display VALID_OFFLINE (traveler name, seat)\nand play positive scan chime;
        note right
          Boundary (BR-063): Offline mode enforces
          same-device duplicate protection only.
          Disconnected devices cannot guarantee
          global real-time duplicate prevention;
          cross-device duplicates are detected in AD-08.
        end note
        stop
      endif
    endif
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Signature & Trip Binding Valid?`:** Uses the cached **public** key only (`NFR-004`), preventing QR forgery while ensuring no private signing secret is ever exposed in browser JavaScript.
* **`Ticket Found in Synced Manifest?`:** Enforces `BR-059`: tickets booked after the last manifest download cannot be blindly trusted offline and surface `UNSYNCHRONIZED_TICKET`.
* **`Synced Status == ACTIVE?`:** Rejects tickets that were already cancelled or boarded prior to the manifest download (`CANCELLED_AT_SYNC`).
* **`Already Scanned on This Device?`:** Enforces `BR-062` same-device duplicate protection immediately in local IndexedDB.

### 7. Alternative and Exception Paths
* **Logout or Cache-Clear Attempt with `PENDING_SYNC` $> 0$ (`FR-077`):** The Operator Web Dashboard intercepts logout/clear actions with a blocking warning showing the exact unsynced scan count to prevent accidental loss of boarding records.
* **Private/Incognito Browser Mode (`ASM-06`):** If IndexedDB persistence fails during package download, the dashboard aborts offline preparation and instructs staff to switch to a standard browser window.
* **Explicit Multi-Device Limitation (`BR-063`):** If two offline staff devices simultaneously scan the same ticket at different bus doors, both accept locally; the cross-device duplicate is surfaced and preserved as `DUPLICATE_CONFLICT` during synchronization (`AD-08`).

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-068`, `FR-069`, `FR-074`, `FR-075`, `FR-076`, `FR-077`, `FR-078`, `FR-105`
* **Business Rules:** `BR-005`, `BR-056`, `BR-059`, `BR-060`, `BR-061`, `BR-062`, `BR-063`, `BR-064`

---

## Diagram H (`AD-08`): Offline Synchronization

### 1. Diagram Title
**AD-08: Idempotent Offline Verification Synchronization and Conflict Reconciliation Workflow**

### 2. Purpose
Models automatic and manual batch uploading of locally stored offline verification records once connectivity returns, non-destructive detection of cross-device duplicate scans (`DUPLICATE_CONFLICT`) and post-sync cancellations (`CANCELLED_CONFLICT`), and auditable conflict resolution by the Operator Manager under `OD-008`.

### 3. Relevant Actors and Swimlanes
* **Actors:** Operator Staff / PWA Dashboard (Upload), Operator Manager (Conflict Reconciliation)
* **Swimlanes:** `Operator Dashboard`, `Backend`, `Database`, `Operator Manager`

### 4. Preconditions
* One or more `PENDING_SYNC` records exist in the Operator Web Dashboard's IndexedDB from `AD-07`.
* Internet connectivity is restored and staff authentication is valid (or re-authenticated).

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD08_Offline_Synchronization
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-08: Offline Verification Synchronization and Conflict Reconciliation

|Operator Dashboard|
start
:Detect restored connectivity [Internet Available]\n(or Staff triggers Sync Now);
:Retrieve PENDING_SYNC records from IndexedDB;
:Upload batch with client log_uuid per record;

|Backend|
:Authenticate staff session and verify\noperator_id tenant isolation;

repeat
  :Extract next verification record from batch;
  |Database|
  :Check if log_uuid already processed\n(Idempotency check);
  |Backend|
  if (Already Processed?) then ([Duplicate Upload])
    :Return existing SYNCED status\n(No duplicate insert);
  else ([New Record])
    |Database|
    :BEGIN ACID Transaction\nSELECT ElectronicTicket FOR UPDATE;
    |Backend|
    if (Record Outcome == VALID_OFFLINE?) then ([Rejected Offline Scan])
      |Database|
      :Append rejected scan to TicketVerificationLog\n(preserving offline UTC & sync timestamps);
      :COMMIT Transaction;
    else ([Valid Offline Scan])
      if (Central Ticket State?) then ([Central Ticket ACTIVE])
        |Database|
        :Transition ticket ACTIVE -> USED;
        :Insert TicketVerificationLog\n(mode=OFFLINE_SYNC, offline_ts, sync_ts);
        :COMMIT Transaction;
      elseif (Central State?) then ([Already USED by Another Device])
        |Database|
        :Preserve existing central USED record\n(Do NOT silently overwrite);
        :Insert SyncConflictRecord\n(type = DUPLICATE_CONFLICT, both devices,\nstaff IDs, UTC timestamps — OD-008);
        :COMMIT Transaction;
      else ([Central Ticket CANCELLED])
        |Database|
        :Preserve central CANCELLED status\n(Authoritative per OD-008);
        :Insert SyncConflictRecord\n(type = CANCELLED_CONFLICT,\noffline scan metadata);
        :COMMIT Transaction;
      endif
    endif
  endif
repeat while (More Records in Batch?) is ([Yes])
-> [Batch Complete];

|Backend|
:Return per-record synchronization results;

fork
  |Operator Dashboard|
  :Mark acknowledged IndexedDB records SYNCED\nand decrement pending badge to 0;
  :Schedule auto-purge of offline manifest\n24 hours post-departure (NFR-033);
fork again
  |Backend|
  if (Any Conflicts Flagged?) then ([No Conflicts])
    :Synchronization complete with zero conflicts;
  else ([Conflicts Exist])
    :Alert Operator Manager on Web Dashboard;
    |Operator Manager|
    :Open Conflict Reconciliation screen\n(scoped strictly to own operator_id);
    :Inspect conflicting devices, staff IDs,\nand UTC timestamps (First-Timestamp-Wins);
    :Select resolution outcome and enter\nmandatory resolution note;
    |Database|
    :Update SyncConflictRecord to RESOLVED\nand append immutable AuditLog entry;
  endif
end fork
stop
@enduml
```

### 6. Explanation of Major Decisions
* **`Already Processed?` (`[Duplicate Upload]`):** Enforces `NFR-012` idempotency via client-generated `log_uuid` so interrupted/retried batch uploads never create duplicate verification logs or false conflicts.
* **`Central Ticket State?`:** Distinguishes clean offline reconciliations (`ACTIVE` $\rightarrow$ `USED`) from cross-device duplicate boardings (`DUPLICATE_CONFLICT`) and tickets cancelled online after manifest sync (`CANCELLED_CONFLICT`), strictly prohibiting silent overwrites (`NFR-031`).
* **`Any Conflicts Flagged?`:** Routes conflicts to the Operator Manager reconciliation queue (`FR-082`, `OD-008`) while clean batches conclude immediately.

### 7. Alternative and Exception Paths
* **Connection Drops Mid-Batch:** Unacknowledged IndexedDB logs retain `PENDING_SYNC` status and automatically re-upload on the next reconnect; already-committed items skip cleanly via `log_uuid`.
* **Expired Staff Token on Reconnect:** Dashboard prompts token refresh or re-authentication while keeping all local `PENDING_SYNC` logs intact in IndexedDB.
* **Missing Resolution Note:** Backend rejects conflict closure with HTTP `400` until the Operator Manager enters a non-empty audit note.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-079`, `FR-080`, `FR-081`, `FR-082`, `FR-099`, `FR-100`
* **Business Rules:** `BR-005`, `BR-063`, `BR-064`, `BR-065`, `BR-073`

---

## Diagram I (`AD-09`): Booking Cancellation and Refund

### 1. Diagram Title
**AD-09: Full-Booking Passenger Cancellation and Tiered Refund Processing Workflow**

### 2. Purpose
Details how a Passenger cancels an entire `CONFIRMED` booking before the $24$-hour deadline (`OD-004`, `OD-009`), atomically invalidating all linked individual tickets, releasing seats back to inventory, calculating tiered refunds (`OD-005`), executing gateway or administrative refund settlement, and notifying the passenger.

### 3. Relevant Actors and Swimlanes
* **Actors:** Passenger (Primary), Chapa Payment Gateway (Supporting), FCM & Email Service (Supporting)
* **Swimlanes:** `Passenger`, `Flutter App`, `Backend`, `Database`, `Payment Provider`, `Notification Service`

### 4. Preconditions
* Passenger is authenticated and owns a `CONFIRMED` booking with a linked `SUCCESSFUL` payment.
* Current time is before departure.

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD09_Booking_Cancellation_Refund
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-09: Full-Booking Cancellation and Tiered Refund Processing

|Passenger|
start
:Open confirmed booking and select Cancel Booking;
|Flutter App|
:Display full-booking cancellation notice (OD-009)\nand estimated tiered refund preview;
|Passenger|
:Confirm full-booking cancellation;
|Flutter App|
:Submit cancellation request for booking_id;

|Backend|
:Verify booking ownership and CONFIRMED status;
if (Owner & Status Valid?) then ([Unauthorized / Not Confirmed])
  |Flutter App|
  :Display 403/409 rejection message;
  stop
else ([Valid])
  |Backend|
  :Check cancellation deadline\n(departure_time - 24h > now — OD-004);
  if (Before 24h Deadline?) then ([Past Cancellation Deadline])
    |Flutter App|
    :Display 400 error citing 24-hour\nnon-refundable cutoff policy;
    stop
  else ([Within Deadline])
    |Database|
    :BEGIN ACID Transaction\nLock Booking, ElectronicTickets, and Seats;
    :Check if ANY linked ticket status == USED;
    if (Any Ticket Already Used?) then ([Ticket Used])
      :ROLLBACK Transaction;
      |Flutter App|
      :Display 409 Conflict\n(Cannot cancel booking with boarded tickets);
      stop
    else ([All Tickets ACTIVE])
      :Transition parent Booking to CANCELLED;
      :Invalidate ALL linked individual\nElectronicTickets to CANCELLED;
      :Release all associated TripSeatInventory\nrows back to AVAILABLE;
      |Backend|
      :Calculate tiered refund percentage (OD-005):\n- >= 48h before departure -> 100%\n- 24h to 48h before departure -> 80%;
      :Validate cumulative_refunds + refund_amount\n<= original paid_amount (BR-049);
      |Database|
      :Insert RefundTransaction (status = PENDING)\nlinked to original SUCCESSFUL PaymentTransaction;
      :COMMIT Transaction;

      |Backend|
      if (Gateway API Refund Supported?) then ([Automated Chapa Refund])
        :Submit refund request to Chapa Sandbox;
        |Payment Provider|
        :Process refund and return settlement confirmation;
        |Backend|
        :Verify refund completion;
        |Database|
        :Update RefundTransaction to COMPLETED;
        :Update PaymentTransaction to\nREFUNDED (100%) or PARTIALLY_REFUNDED (80%);
        :Append immutable AuditLog entry;
      else ([Manual Admin Disbursement Fallback])
        |Database|
        :Queue PENDING refund in Admin\nReconciliation Dashboard (UC-40);
        |Backend|
        :Await Admin disbursement confirmation\nto mark COMPLETED and update payment state;
      endif

      fork
        |Notification Service|
        :Dispatch asynchronous bilingual cancellation\nand refund status notice (FCM + Email);
      fork again
        |Flutter App|
        :Update booking & tickets to CANCELLED\nand display refund status/amount (ETB);
      end fork
      stop
    endif
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Before 24h Deadline?`:** Enforces `OD-004` so bookings within $24$ hours of departure cannot be cancelled online (also limiting offline manifest `CANCELLED_CONFLICT` exposure).
* **`Any Ticket Already Used?`:** Enforces `BR-066` so a booking cannot be refunded once any traveler has boarded.
* **`Gateway API Refund Supported?`:** Supports automated Chapa Sandbox refund disbursement while preserving a clean auditable fallback (`FR-085`, `UC-36` A1) if the active sandbox environment requires manual administrative settlement.
* **Tiered Refund Calculation (`OD-005`):** Strictly distinguishes $100\%$ refunds ($\ge 48\text{h} \rightarrow$ `REFUNDED`) from $80\%$ refunds ($24$–$48\text{h} \rightarrow$ `PARTIALLY_REFUNDED`) while keeping original payment records intact (`BR-040`, `BR-071`).

### 7. Alternative and Exception Paths
* **No Partial Booking Cancellation (`OD-009`):** Attempting to cancel only $1$ of $3$ travelers is disallowed in v1.0; cancelling always invalidates the parent booking and every linked individual ticket together.
* **Over-Refund Prevention (`BR-049`):** Backend rejects any refund request whose cumulative total exceeds the original verified paid amount with HTTP `409 Conflict`.
* **Gateway Refund API Failure:** The booking remains safely `CANCELLED` (seats released), the `RefundTransaction` stays `PENDING` with a retryable alert in the Administrator Monitoring Dashboard (`UC-40`), and the cancellation is never rolled back.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-083`, `FR-084`, `FR-085`, `FR-086`, `FR-087`, `FR-088`, `FR-089`, `FR-099`
* **Business Rules:** `BR-040`, `BR-046`, `BR-049`, `BR-055`, `BR-066`, `BR-067`, `BR-068`, `BR-069`, `BR-071`, `BR-073`

---

## Diagram J (`AD-10`): Operator Trip Management

### 1. Diagram Title
**AD-10: End-to-End Operator Fleet Setup, Direct Route Creation, Trip Publishing, and Operational Lifecycle Workflow**

### 2. Purpose
Captures the complete tenant-isolated operator workflow from registering buses, configuring seat layouts, creating direct origin-to-destination routes, and scheduling/publishing validated trips through ongoing booking manifest oversight, schedule modifications, and cascading trip cancellations.

### 3. Relevant Actors and Swimlanes
* **Actors:** Operator Manager (Primary), Chapa Payment Gateway (Supporting), FCM & Email Service (Supporting)
* **Swimlanes:** `Operator Manager`, `Operator Dashboard`, `Backend`, `Database`, `Payment Provider`, `Notification Service`

### 4. Preconditions
* The bus operator has been reviewed and set to `APPROVED` by a System Administrator (`BR-004`).
* Operator Manager is authenticated on the Operator Web Dashboard; active standardized Ethiopian locations exist (`FR-023`).

### 5. Activity Diagram (PlantUML Source)

```plantuml
@startuml BTE_AD10_Operator_Trip_Management
skinparam shadowing false
skinparam roundcorner 10
skinparam ActivityBackgroundColor #F8FAFC
skinparam ActivityBorderColor #334155
skinparam ArrowColor #334155
skinparam SwimlaneBorderColor #475569
skinparam SwimlaneTitleFontStyle bold

title AD-10: Operator Fleet Setup, Trip Scheduling, and Operational Management

|Operator Manager|
start
:Register Bus (unique plate, model, capacity);
|Backend|
:Validate operator_id ownership and unique plate;
|Database|
:Save ACTIVE bus under operator_id;

|Operator Manager|
:Configure bus seat layout\n(unique seat labels + grid coordinates);
|Backend|
:Validate unique labels and no active\nbooked-trip immutability conflict;
|Database|
:Persist BusSeatTemplate;

|Operator Manager|
:Create Direct Route\n(select active origin & destination);
|Backend|
:Validate origin != destination and\nno duplicate active direct route for operator;
|Database|
:Persist DirectRoute (No intermediate stops);

|Operator Manager|
:Create Scheduled Trip\n(route, ACTIVE bus, departure/arrival EAT, ETB fare);
|Backend|
:Validate departure > now, arrival > departure,\nfare > 0 ETB, and bus schedule non-overlap;
if (Schedule & Bus Assignment Valid?) then ([Invalid / Bus Overlap])
  |Operator Dashboard|
  :Display 400/409 validation or overlap error;
  stop
else ([Valid Schedule])
  |Database|
  :Create Trip (DRAFT or PUBLISHED) and\ninitialize TripSeatInventory from BusSeatTemplate;
  |Operator Manager|
  :Publish Trip (becomes searchable\nuntil 1-hour booking cutoff);

  :Manage Published Trip Operations;
  if (Operational Action?) then ([View Manifest / Bookings])
    |Database|
    :Retrieve tenant-scoped live passenger manifest\n(travelers, seats, ticket & boarding statuses);
    |Operator Dashboard|
    :Display manifest with CSV/PDF export option;
    stop
  elseif (Action?) then ([Reschedule Trip / Swap Bus])
    |Operator Manager|
    :Submit updated departure/arrival time\nor replacement ACTIVE bus;
    |Backend|
    :Validate non-overlap and seat-map\ncompatibility with existing booked seats;
    if (Update Valid & Compatible?) then ([Incompatible / Overlap])
      |Operator Dashboard|
      :Display 409 Conflict error;
      stop
    else ([Valid])
      |Database|
      :Update Trip schedule / bus assignment;
      |Notification Service|
      :Dispatch async bilingual schedule-change\nnotifications to all confirmed passengers;
      stop
    endif
  else ([Cancel Trip])
    |Operator Manager|
    :Confirm Trip Cancellation with reason;
    |Database|
    :BEGIN ACID Transaction\nSet Trip = CANCELLED (block new bookings);
    :Release active holds and cancel ALL\nCONFIRMED bookings & ACTIVE e-tickets;
    :Create PENDING 100% RefundTransactions\nfor every confirmed booking (BR-025);
    :COMMIT Transaction;
    fork
      |Payment Provider|
      :Initiate 100% refunds via Chapa Sandbox\n(or queue Admin fallback per OD-005);
    fork again
      |Notification Service|
      :Dispatch bulk async bilingual trip-cancellation\nnotifications (FCM + Email);
    fork again
      |Database|
      :Append immutable trip-cancellation\nentry to AuditLog;
    end fork
    |Operator Dashboard|
    :Confirm trip cancelled and refunds queued;
    stop
  endif
endif
@enduml
```

### 6. Explanation of Major Decisions
* **`Schedule & Bus Assignment Valid?`:** Enforces `BR-017` (preventing operationally impossible overlapping trips for the same vehicle), `BR-019` (future departure, arrival strictly after departure), and `BR-020` ($\text{fare} > 0\text{ ETB}$).
* **`Operational Action?` (`[View Manifest]`, `[Reschedule Trip]`, `[Cancel Trip]`):** Separates read-only manifest monitoring from passenger-impacting modifications that require compatibility checks, notifications, or cascading $100\%$ refunds.
* **`Update Valid & Compatible?`:** Enforces `BR-012` / `FR-033` so swapping a booked trip onto a smaller or differently numbered bus cannot orphan already-confirmed passenger seat labels.

### 7. Alternative and Exception Paths
* **Seat Layout Edit or Bus/Route Deactivation Lock (`FR-021`, `FR-029`, `FR-041`):** Attempting to deactivate a bus/route or edit a bus seat layout while referenced by a future published trip with active holds or confirmed bookings returns HTTP `409 Conflict`.
* **Duplicate Direct Route (`FR-027`):** Creating a second active direct route with identical `(origin, destination)` for the same operator returns HTTP `409 Conflict`.
* **Suspended Operator Attempt (`FR-013`, `BR-008`):** A suspended operator is blocked (`403`) from publishing new trips while retaining access to view manifests or cancel existing trips.
* **Cancelling Trip with Zero Bookings:** Transitions cleanly to `CANCELLED` and writes an audit log entry without invoking payment refunds or bulk notifications.

### 8. Related FR and BR Identifiers
* **Functional Requirements:** `FR-014`, `FR-019`, `FR-020`, `FR-021`, `FR-022`, `FR-026`, `FR-027`, `FR-028`, `FR-029`, `FR-030`, `FR-031`, `FR-032`, `FR-033`, `FR-034`, `FR-035`, `FR-040`, `FR-041`, `FR-042`, `FR-085`, `FR-087`, `FR-092`, `FR-099`
* **Business Rules:** `BR-004`, `BR-005`, `BR-008`, `BR-010`, `BR-011`, `BR-012`, `BR-013`, `BR-014`, `BR-015`, `BR-016`, `BR-017`, `BR-018`, `BR-019`, `BR-020`, `BR-021`, `BR-022`, `BR-023`, `BR-024`, `BR-025`, `BR-067`, `BR-073`