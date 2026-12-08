# BusTicket Ethiopia — Requirements Traceability Matrix (RTM)

**Document ID:** BTE-RTM-1.1  
**Document Version:** 1.1 (Locked Baseline for Academic Supervisor Review & Design Phase)  
**Scope:** Bidirectional traceability connecting every finalized functional requirement (`FR-001`–`FR-107`) and non-functional requirement (`NFR-001`–`NFR-037`) to its governing business rules, system module, proposed test case ID, and measurable acceptance criteria.

---

## 1. Functional Requirements Traceability

| Req ID | Requirement Summary | Related BR(s) | System Module | Test Case ID | Measurable Acceptance Criteria |
|---|---|---|---|---|---|
| FR-001 | Passenger account registration & verification | BR-001 | 1. Auth & AuthZ | TC-FR-001 | Valid submission creates verified `PASSENGER` account; duplicate email/phone returns `409 Conflict`. |
| FR-002 | User login issuing access/refresh tokens | BR-002, BR-003 | 1. Auth & AuthZ | TC-FR-002 | Valid credentials return JWT access ($\le 15$m) + refresh tokens; invalid credentials return `401`. |
| FR-003 | User logout revoking refresh token | BR-002 | 1. Auth & AuthZ | TC-FR-003 | Logout invalidates refresh token; subsequent refresh attempt fails with `401`. |
| FR-004 | Password recovery via time-limited token/OTP | BR-001, BR-002 | 1. Auth & AuthZ | TC-FR-004 | Valid unexpired code resets password; expired/reused code is rejected (`400`). |
| FR-005 | Authenticated password change | BR-002 | 1. Auth & AuthZ | TC-FR-005 | Password updates only when current password matches hash; old password stops working. |
| FR-006 | RBAC & tenant access enforcement on APIs | BR-002, BR-003, BR-005 | 1. Auth & AuthZ | TC-FR-006 | Cross-role and cross-operator requests consistently return `403 Forbidden`; unauthenticated return `401`. |
| FR-007 | Passenger profile view and update | BR-001, BR-003 | 2. Passenger Mgmt | TC-FR-007 | Updated profile fields persist and reload; Passenger cannot edit another user's profile. |
| FR-008 | Passenger booking history by status | BR-034, BR-040 | 2. Passenger Mgmt | TC-FR-008 | History lists only owning passenger's bookings accurately filtered by status tabs. |
| FR-009 | Admin searches/suspends/reactivates passengers | BR-003, BR-006 | 2. Passenger Mgmt | TC-FR-009 | Suspended passenger cannot log in or create new holds; reactivation restores access. |
| FR-010 | Prospective operator submits registration | BR-004 | 3. Operator Mgmt | TC-FR-010 | Application saved in `PENDING_APPROVAL` status; operator cannot publish trips yet. |
| FR-011 | Admin approves or rejects operator registration | BR-004, BR-006, BR-073 | 3. Operator Mgmt | TC-FR-011 | Approval activates operator; rejection requires non-empty reason and logs audit entry. |
| FR-012 | Operator Manager updates own company profile | BR-005 | 3. Operator Mgmt | TC-FR-012 | Operator A updates own profile successfully; attempt against Operator B returns `403`. |
| FR-013 | Admin suspends or reactivates operator | BR-006, BR-008, BR-073 | 3. Operator Mgmt | TC-FR-013 | Suspended operator's trips vanish from new search; new trip publishing returns `403`. |
| FR-014 | Multi-operator data isolation enforcement | BR-005 | 3. Operator Mgmt | TC-FR-014 | Integration tests across all operator endpoints confirm $0$ cross-tenant records returned/modified. |
| FR-015 | Operator Manager creates staff accounts | BR-005, BR-007 | 4. Staff Mgmt | TC-FR-015 | Created staff account automatically binds to manager's `operator_id` with `OPERATOR_STAFF` role. |
| FR-016 | Operator Manager updates/deactivates staff | BR-005, BR-007 | 4. Staff Mgmt | TC-FR-016 | Staff status toggles cleanly; manager cannot modify staff of another operator. |
| FR-017 | Operator Manager assigns staff to trips | BR-005, BR-056 | 4. Staff Mgmt | TC-FR-017 | Assigned staff sees trip in verification list; unassigned staff receives `403` on that trip. |
| FR-018 | Revoke tokens & sync on deactivated staff | BR-007, BR-056 | 4. Staff Mgmt | TC-FR-018 | Deactivated staff immediately fails token refresh, online scan, and offline manifest download. |
| FR-019 | Register bus with unique plate & capacity | BR-010 | 5. Bus Mgmt | TC-FR-019 | Valid bus saves under operator; duplicate plate number returns `409 Conflict`. |
| FR-020 | Update bus details & operational status | BR-005, BR-010 | 5. Bus Mgmt | TC-FR-020 | Bus metadata/status updates persist when no active future booking conflict exists. |
| FR-021 | Block bus deactivation with active booked trips | BR-016 | 5. Bus Mgmt | TC-FR-021 | Setting bus to `INACTIVE`/`MAINTENANCE` returns `409` if future trip has holds/bookings. |
| FR-022 | List and filter operator's own buses | BR-005 | 5. Bus Mgmt | TC-FR-022 | Endpoint returns exclusively buses belonging to authenticated manager's operator. |
| FR-023 | Admin creates/updates bilingual Ethiopian locations | BR-006, BR-009 | 6. Location Mgmt | TC-FR-023 | Admin creates standardized city/terminal (`name_en`, `name_am`); non-admin attempts return `403`. |
| FR-024 | Admin deactivates obsolete locations | BR-009 | 6. Location Mgmt | TC-FR-024 | Deactivated location excluded from new route selectors; historical trips still display its name. |
| FR-025 | Expose active locations to operators/passengers | BR-009 | 6. Location Mgmt | TC-FR-025 | Search and route forms list only `ACTIVE` locations accurately. |
| FR-026 | Operator Manager creates direct routes | BR-013, BR-014 | 7. Route Mgmt | TC-FR-026 | Valid direct route (`Origin` $\neq$ `Dest`) saves with zero intermediate stops. |
| FR-027 | Reject identical origin/dest or duplicate route | BR-014, BR-015 | 7. Route Mgmt | TC-FR-027 | Same origin/dest returns `400`; duplicate active route for same operator returns `409`. |
| FR-028 | Update or deactivate operator's own routes | BR-005, BR-016 | 7. Route Mgmt | TC-FR-028 | Allowed updates save cleanly; historical trips referencing deactivated route remain readable. |
| FR-029 | Block route deactivation with active future trips | BR-016 | 7. Route Mgmt | TC-FR-029 | Deactivating route linked to future booked trip returns `409 Conflict`. |
| FR-030 | Create scheduled trip (`DRAFT`/`PUBLISHED`) | BR-018, BR-019, BR-020 | 8. Trip & Schedule | TC-FR-030 | Trip saves with valid operator-owned route, active bus, times, and positive flat ETB fare. |
| FR-031 | Validate trip times, fare, and bus overlaps | BR-017, BR-019, BR-020 | 8. Trip & Schedule | TC-FR-031 | Past departure, arrival $\le$ departure, fare $\le 0$, or overlapping bus assignment returns `400`/`409`. |
| FR-032 | Publish validated draft trip | BR-021, BR-022 | 8. Trip & Schedule | TC-FR-032 | Transitioning `DRAFT` $\rightarrow$ `PUBLISHED` exposes trip in search until $1$-hour cutoff time. |
| FR-033 | Reschedule trip or compatible bus swap + notify | BR-012, BR-024 | 8. Trip & Schedule | TC-FR-033 | Valid update persists and queues notifications for $100\%$ of confirmed passengers; incompatible bus rejected. |
| FR-034 | Cancel trip with cascading booking/refund action | BR-023, BR-025, BR-073 | 8. Trip & Schedule | TC-FR-034 | Trip becomes `CANCELLED`; all confirmed bookings/tickets cancel, $100\%$ refunds queue, notifications dispatch. |
| FR-035 | View trip passenger manifest | BR-005, BR-052 | 8. Trip & Schedule | TC-FR-035 | Manifest displays accurate traveler names, seats, booking refs, and live boarding status. |
| FR-036 | Search trips by origin, destination, and date | BR-013, BR-021 | 9. Trip Search | TC-FR-036 | Query returns only matching direct trips on requested EAT calendar date. |
| FR-037 | Exclude past-cutoff/suspended trips; show details | BR-008, BR-021, BR-022 | 9. Trip Search | TC-FR-037 | Past-cutoff, draft, cancelled, or suspended-operator trips are excluded; available seat count is exact. |
| FR-038 | Filter and sort search results | BR-021 | 9. Trip Search | TC-FR-038 | Results accurately filter by operator and sort ascending/descending by fare and departure time. |
| FR-039 | Explicit empty-state response on zero matches | BR-021 | 9. Trip Search | TC-FR-039 | Non-matching search returns HTTP `200` with empty list and clear UI message. |
| FR-040 | Configure bus seat map with unique seat labels | BR-011 | 10. Seat Config | TC-FR-040 | Valid grid saves; duplicate seat label within same bus returns `400`. |
| FR-041 | Lock bus seat map during active trip bookings | BR-012 | 10. Seat Config | TC-FR-041 | Attempting to modify seat layout of bus with active holds/bookings returns `409`. |
| FR-042 | Initialize trip seat inventory on trip creation | BR-011, BR-026 | 10. Seat Config | TC-FR-042 | New trip contains exact count of `AVAILABLE` seats matching bus template. |
| FR-043 | Render live interactive seat map in mobile app | BR-026, BR-027 | 10. Seat Config | TC-FR-043 | UI accurately differentiates `AVAILABLE`, `HELD`, and `BOOKED` states; non-available seats unselectable. |
| FR-044 | Select $1$ to $5$ available seats for temporary hold | BR-027, BR-031 | 11. Seat Hold | TC-FR-044 | Selecting $> 5$ or non-available seat blocked client- and server-side. |
| FR-045 | Atomic all-or-nothing $10$-min temporary seat lock | BR-026, BR-028, BR-030, BR-032 | 11. Seat Hold | TC-FR-045 | Concurrent holds for overlapping seats yield $1$ success (`HELD`) and $0$ partial holds for losing requests. |
| FR-046 | Display live hold expiration countdown timer | BR-028 | 11. Seat Hold | TC-FR-046 | Countdown syncs with backend `expires_at` timestamp and locks checkout UI upon reaching `00:00`. |
| FR-047 | Auto-release expired unpaid holds | BR-029 | 11. Seat Hold | TC-FR-047 | After $10$ minutes without verified payment, seats return to `AVAILABLE` and booking becomes `EXPIRED`. |
| FR-048 | Passenger manually releases unpaid hold | BR-029 | 11. Seat Hold | TC-FR-048 | Aborting checkout immediately transitions held seats back to `AVAILABLE`. |
| FR-049 | Capture individual traveler details per held seat | BR-036, BR-037 | 12. Multi-Pass Booking | TC-FR-049 | Missing traveler name/phone for any selected seat returns `400`; valid 1-to-1 mapping accepted. |
| FR-050 | Validate hold, cutoff, and travelers pre-booking | BR-022, BR-030, BR-037 | 12. Multi-Pass Booking | TC-FR-050 | Expired hold, foreign hold, or passed $1$-hour cutoff rejects booking creation cleanly. |
| FR-051 | Create `PENDING_PAYMENT` parent booking + fare | BR-034, BR-035, BR-038 | 12. Multi-Pass Booking | TC-FR-051 | Single parent booking created with unique ref, all travelers linked, and $\text{total} = \text{fare} \times \text{seats}$. |
| FR-052 | Passenger views full multi-passenger booking | BR-034, BR-039 | 12. Multi-Pass Booking | TC-FR-052 | Detail screen displays parent ref, separate booking & payment statuses, and all traveler-seat pairs. |
| FR-053 | Initiate payment for valid `PENDING_PAYMENT` | BR-041 | 13. Online Payment | TC-FR-053 | Rejects payment initiation if booking is `EXPIRED`, `CANCELLED`, or already `CONFIRMED`. |
| FR-054 | Create `PENDING` payment + Chapa checkout | BR-041, BR-044, BR-046 | 13. Online Payment | TC-FR-054 | Backend persists `PENDING` transaction with unique ref and returns valid Chapa sandbox checkout URL. |
| FR-055 | Hand off checkout without storing credentials | BR-042 | 13. Online Payment | TC-FR-055 | Inspection of DB, logs, and mobile local storage confirms zero stored card/PIN data. |
| FR-056 | Retry failed payment within valid hold | BR-046, BR-047 | 13. Online Payment | TC-FR-056 | After `FAILED` attempt, passenger can generate new payment attempt while hold remains unexpired. |
| FR-057 | Verify Chapa webhook cryptographic signature | BR-043 | 14. Payment Verif. | TC-FR-057 | Tampered or unsigned webhook payloads return `401`/`403` and cause zero state changes. |
| FR-058 | Server-to-server Chapa status/amount check | BR-042 | 14. Payment Verif. | TC-FR-058 | Mismatched amount or currency ($\neq \text{ETB}$) fails verification; confirmed status verified against Chapa API. |
| FR-059 | Idempotent duplicate webhook processing | BR-045 | 14. Payment Verif. | TC-FR-059 | Sending identical signed webhook $10$ times produces exactly $1$ confirmation and $1$ ticket set. |
| FR-060 | Atomic booking confirmation on verified success | BR-026, BR-039, BR-042 | 14. Payment Verif. | TC-FR-060 | Payment $\rightarrow$ `SUCCESSFUL`, Booking $\rightarrow$ `CONFIRMED`, Seats $\rightarrow$ `BOOKED` in single DB transaction. |
| FR-061 | Flag late verified payment after hold expiry | BR-033, BR-048 | 14. Payment Verif. | TC-FR-061 | Payment arriving after seat re-booked sets `RECONCILIATION_REQUIRED`, preserves new owner's seat, queues refund + alert. |
| FR-062 | Generate $1$ `ACTIVE` e-ticket per traveler | BR-050 | 15. E-Ticket Gen | TC-FR-062 | Confirming a $3$-passenger booking automatically generates exactly $3$ distinct `ACTIVE` tickets. |
| FR-063 | Unique ticket ID linked to booking/trip/seat | BR-051, BR-052 | 15. E-Ticket Gen | TC-FR-063 | Every ticket displays unique ID, parent booking ref, operator, trip, seat label, and traveler name. |
| FR-064 | View all individual tickets in mobile app | BR-050, BR-052 | 15. E-Ticket Gen | TC-FR-064 | Multi-passenger booking renders navigable individual ticket cards for each traveler. |
| FR-065 | Cache confirmed e-tickets locally for offline use | BR-050 | 15. E-Ticket Gen | TC-FR-065 | Turning off device internet still renders all confirmed ticket details and QR codes cleanly. |
| FR-066 | Generate unique asymmetrically signed QR payload | BR-051 | 16. QR Gen & Valid | TC-FR-066 | Each ticket in a multi-passenger booking has a distinct QR payload verifiable with platform public key. |
| FR-067 | Render scannable QR code + human-readable ID | BR-051 | 16. QR Gen & Valid | TC-FR-067 | Standard camera scanner reliably decodes rendered QR payload; ticket ID displayed underneath. |
| FR-068 | Cryptographic, trip, operator, and status check | BR-053, BR-055 | 16. QR Gen & Valid | TC-FR-068 | Forged payload, wrong trip, wrong operator, or cancelled ticket fails validation with exact error code. |
| FR-069 | Manual ticket ID fallback lookup in dashboard | BR-056, BR-057 | 16. QR Gen & Valid | TC-FR-069 | Entering valid ticket ID manually executes identical validation and state transition as QR scan. |
| FR-070 | Camera-based QR scanner in Operator Web UI | BR-056 | 17. Online Verif. | TC-FR-070 | Assigned staff opens trip scanner in HTTPS browser and decodes passenger QR via camera. |
| FR-071 | Online validation transitions `ACTIVE` $\rightarrow$ `USED` | BR-054, BR-057 | 17. Online Verif. | TC-FR-071 | Scanning valid ticket online updates central DB to `USED` and logs verifier ID + timestamp. |
| FR-072 | Explicit visual/audio valid/invalid outcome codes | BR-053, BR-055 | 17. Online Verif. | TC-FR-072 | UI shows traveler/seat on `VALID`, and exact reason (`ALREADY_USED`, `WRONG_TRIP`, etc.) on failure. |
| FR-073 | Reject repeat scans of `USED`/`CANCELLED` | BR-054, BR-055 | 17. Online Verif. | TC-FR-073 | Second scan of `USED` ticket rejected with original boarding timestamp; `CANCELLED` rejected. |
| FR-074 | Offline camera QR validation using local manifest | BR-059, BR-060 | 18. Offline Verif. | TC-FR-074 | With network disabled, synced trip tickets validate locally via public key in $\le 300\text{ms}$. |
| FR-075 | Offline same-device duplicate & status checks | BR-060, BR-062 | 18. Offline Verif. | TC-FR-075 | Rescanning same ticket offline returns `ALREADY_SCANNED_LOCALLY`; unsynced ticket rejected. |
| FR-076 | Persist offline verification logs in IndexedDB | BR-061 | 18. Offline Verif. | TC-FR-076 | Every offline scan persists across browser refresh with `PENDING_SYNC`, device ID, and UTC timestamp. |
| FR-077 | Unsynced count badge & logout/clear guard | BR-061, BR-064 | 18. Offline Verif. | TC-FR-077 | Dashboard displays exact `PENDING_SYNC` count and intercepts logout/cache clear with warning. |
| FR-078 | Download assigned trip offline sync package | BR-056, BR-059 | 19. Offline Sync | TC-FR-078 | Assigned staff downloads package for assigned trip; unassigned trip returns `403`. |
| FR-079 | Auto & manual idempotent upload on reconnect | BR-064 | 19. Offline Sync | TC-FR-079 | Restoring network uploads `PENDING_SYNC` batch automatically; duplicate batch upload causes no errors. |
| FR-080 | Reconcile clean offline scans to central `USED` | BR-064 | 19. Offline Sync | TC-FR-080 | Uncontested offline valid scan updates central ticket to `USED` and marks log `SYNCED`. |
| FR-081 | Detect & flag duplicate & cancelled conflicts | BR-063, BR-064, BR-065 | 19. Offline Sync | TC-FR-081 | Two offline devices scanning same ticket creates `DUPLICATE_CONFLICT`; post-sync cancel creates `CANCELLED_CONFLICT`. |
| FR-082 | Operator Manager conflict reconciliation view | BR-005, BR-065, BR-073 | 19. Offline Sync | TC-FR-082 | Manager inspects conflict metadata, submits resolution note, status moves to `RESOLVED` with audit log. |
| FR-083 | Passenger requests full cancellation $\ge 24\text{h}$ | BR-066 | 20. Cancel & Refund | TC-FR-083 | Request $\ge 24\text{h}$ pre-departure succeeds; request $< 24\text{h}$ or with `USED` ticket rejected (`400`). |
| FR-084 | Cancel booking/tickets & release seats | BR-055, BR-066 | 20. Cancel & Refund | TC-FR-084 | Booking and all tickets move to `CANCELLED`; seats return to `AVAILABLE` if trip has not departed. |
| FR-085 | Calculate tiered refund & initiate refund | BR-049, BR-067 | 20. Cancel & Refund | TC-FR-085 | Refund record computes $100\%$ ($\ge 48\text{h}$) or $80\%$ ($24$–$48\text{h}$) linked to original payment. |
| FR-086 | Update payment status on refund completion | BR-046, BR-049 | 20. Cancel & Refund | TC-FR-086 | Confirmed full refund sets payment `REFUNDED`; $80\%$ refund sets `PARTIALLY_REFUNDED`. |
| FR-087 | Trigger bilingual notifications on lifecycle events | BR-068, BR-070, BR-074 | 21. Notifications | TC-FR-087 | Each of the $5$ lifecycle triggers creates notification payload in user's language free of secrets. |
| FR-088 | Dispatch via push (FCM) + Email | BR-068 | 21. Notifications | TC-FR-088 | Successful booking delivers FCM push notification and Email sandbox message. |
| FR-089 | Asynchronous non-blocking notification dispatch | BR-069 | 21. Notifications | TC-FR-089 | Simulated notification gateway timeout/500 leaves booking `CONFIRMED` with zero rollback. |
| FR-090 | Log delivery status & retry transient failures | BR-069 | 21. Notifications | TC-FR-090 | Failed dispatch retries up to $3$ times and records final `SENT` or `FAILED` status. |
| FR-091 | Operator filterable bookings/revenue/occupancy | BR-005, BR-071, BR-072 | 22. Reporting | TC-FR-091 | Operator report matches transaction sums for own operator only across date/route/trip filters. |
| FR-092 | Export operator manifests and reports CSV/PDF | BR-005, BR-072 | 22. Reporting | TC-FR-092 | Downloaded CSV/PDF files open cleanly and match displayed table figures $100\%$. |
| FR-093 | Admin platform-wide aggregated reports | BR-006, BR-071, BR-072 | 22. Reporting | TC-FR-093 | Admin report accurately aggregates bookings, volume, and cancellation rates across all operators. |
| FR-094 | Separate gross, refunded, and net revenue | BR-071 | 22. Reporting | TC-FR-094 | Report explicitly shows $\text{Net} = \text{Gross Confirmed} - \text{Completed Refunds}$ derived from transactions. |
| FR-095 | Admin platform monitoring KPI overview | BR-006 | 23. System Admin | TC-FR-095 | Dashboard displays accurate real-time counts of pending operators, trips, and alerts. |
| FR-096 | Admin cross-operator transaction monitor | BR-006, BR-048 | 23. System Admin | TC-FR-096 | Admin inspects `RECONCILIATION_REQUIRED` items and cannot alter immutable payment amounts. |
| FR-097 | Admin configures platform policy parameters | BR-006, BR-073 | 23. System Admin | TC-FR-097 | Updated policy values apply to subsequent holds/bookings and generate audit entries. |
| FR-098 | Admin manages administrator accounts | BR-003, BR-006, BR-073 | 23. System Admin | TC-FR-098 | Admin creates/deactivates peer admin; system blocks self-deactivation of the last active admin. |
| FR-099 | Auto-log security, admin, & financial actions | BR-073 | 24. Audit Logging | TC-FR-099 | Triggering each critical event automatically inserts a matching audit record. |
| FR-100 | Complete structured audit entry without secrets | BR-070, BR-073 | 24. Audit Logging | TC-FR-100 | Audit entries include actor, role, entity, UTC timestamp, IP, and zero plaintext passwords/tokens. |
| FR-101 | Admin searches and filters audit logs | BR-006, BR-073 | 24. Audit Logging | TC-FR-101 | Filtering by date, actor, operator, or action type returns accurate matching records. |
| FR-102 | Append-only audit log immutability | BR-073 | 24. Audit Logging | TC-FR-102 | No API route exists to edit/delete audit entries; direct HTTP `PUT`/`DELETE` returns `404`/`405`. |
| FR-103 | Accessible seat selection list/semantics | BR-026, BR-027 | 10. Seat Config | TC-FR-103 | With TalkBack enabled, tester identifies and selects $2$ available seats without viewing the screen. |
| FR-104 | Screen-reader e-ticket & high-brightness QR | BR-050, BR-051 | 15. E-Ticket Gen | TC-FR-104 | TalkBack reads route, seat, traveler, status, and Ticket ID accurately; QR opens in full-screen high brightness. |
| FR-105 | Hold countdown & scan audio/haptic cues | BR-028, BR-057 | 11 / 17 / 18 | TC-FR-105 | Hold timer triggers TalkBack alert at $2\text{m}$/$30\text{s}$; dashboard plays distinct valid vs. invalid tones on scan. |
| FR-106 | English/Amharic UI language switcher | BR-074 | 2. Passenger Mgmt | TC-FR-106 | Switching `en` $\leftrightarrow$ `am` updates $100\%$ of passenger UI labels immediately and persists across app restart. |
| FR-107 | Bilingual locations & notifications | BR-009, BR-074 | 6 / 21 | TC-FR-107 | Searching/selecting cities works in both scripts; confirmation notifications match user's preferred language. |

---

## 2. Non-Functional Requirements Traceability

| Req ID | Category | Related BR(s) | Test Case ID | Verification Method & Acceptance Criteria |
|---|---|---|---|---|
| NFR-001 | Security | BR-002 | TC-NFR-001 | DB inspection confirms Argon2id/bcrypt ($\ge 12$) hashes; zero plaintext passwords in DB/logs. |
| NFR-002 | Security | BR-002, BR-003, BR-005 | TC-NFR-002 | Automated auth/RBAC matrix test passes $100\%$ across all endpoints; expired access token rejected. |
| NFR-003 | Security | BR-043 | TC-NFR-003 | Deployment TLS scan verifies HTTPS (TLS 1.2+) enforced and HTTP redirected. |
| NFR-004 | Security | BR-051, BR-060 | TC-NFR-004 | Browser bundle inspection confirms zero private keys; tampered QR fails signature check. |
| NFR-005 | Security | BR-002 | TC-NFR-005 | SQL injection, malformed DTO, CORS, and brute-force rate-limit tests blocked with `400`/`403`/`429`. |
| NFR-006 | Security | BR-042 | TC-NFR-006 | Security audit confirms zero card/CVV/PIN fields in schema, logs, or client storage. |
| NFR-007 | Performance | — | TC-NFR-007 | k6/JMeter load test ($50$ VUs) records p95 $\le 1.5\text{s}$ for standard CRUD APIs. |
| NFR-008 | Performance | — | TC-NFR-008 | Load test against $10,000$ trips ($50$ VUs) records p95 $\le 2.5\text{s}$ for search & seat maps. |
| NFR-009 | Performance | BR-057, BR-060 | TC-NFR-009 | Online scan p95 $\le 1.0\text{s}$; offline local verification timer $\le 300\text{ms}$ across $50$ scans. |
| NFR-010 | Performance | BR-029 | TC-NFR-010 | Expired hold becomes re-bookable within $\le 60\text{s}$ of expiration timestamp. |
| NFR-011 | Reliability | BR-069 | TC-NFR-011 | Booking confirmation succeeds $100\%$ when notification provider is mocked offline. |
| NFR-012 | Reliability | BR-045, BR-064 | TC-NFR-012 | $10\times$ replay of identical payment webhook and sync batch creates zero duplicates. |
| NFR-013 | Reliability | BR-040 | TC-NFR-013 | Backup script generates valid PostgreSQL dump; clean restore test passes data checksums. |
| NFR-014 | Availability | — | TC-NFR-014 | Uptime monitor records $\ge 99.0\%$ availability over scheduled pilot evaluation window. |
| NFR-015 | Availability | BR-059, BR-060 | TC-NFR-015 | Disconnecting backend server allows $100\%$ of synced trip tickets to verify offline. |
| NFR-016 | Usability | — | TC-NFR-016 | Usability test with $\ge 5$ users achieves $\ge 85\%$ unassisted completion in $\le 4$ minutes. |
| NFR-017 | Usability | — | TC-NFR-017 | Negative UI tests confirm actionable error copy (`en`/`am`) and zero raw stack traces displayed. |
| NFR-018 | Usability | BR-020, BR-074 | TC-NFR-018 | UI displays ETB currency, EAT (UTC+3) times, and renders Ethiopic script cleanly without missing glyphs. |
| NFR-019 | Maintainability | — | TC-NFR-019 | CI pipeline passes `tsc --noEmit` (`strict: true`), ESLint, and modular NestJS build. |
| NFR-020 | Maintainability | — | TC-NFR-020 | Swagger UI loads valid OpenAPI 3.0 spec covering $100\%$ of implemented endpoints. |
| NFR-021 | Maintainability | — | TC-NFR-021 | Jest coverage report confirms $\ge 80\%$ line coverage on core booking/payment/sync modules. |
| NFR-022 | Scalability | BR-005 | TC-NFR-022 | Seeding $100$ operators runs with zero schema changes and maintains isolated query behavior. |
| NFR-023 | Scalability | — | TC-NFR-023 | Code audit & two-instance smoke test confirm zero in-memory session affinity dependencies. |
| NFR-024 | Compatibility | — | TC-NFR-024 | Flutter app passes UI/functional checks on Android 8.0 (API 26) emulator (`360dp`–`600dp`). |
| NFR-025 | Compatibility | — | TC-NFR-025 | Web dashboards pass cross-browser verification on Chrome, Firefox, and Edge (desktop + mobile). |
| NFR-026 | Compatibility | BR-056 | TC-NFR-026 | Camera QR scanner initializes over HTTPS via WebRTC on Chrome/Firefox/Edge without plugins. |
| NFR-027 | Data Integrity | BR-026, BR-030 | TC-NFR-027 | $100$ parallel HTTP seat-hold requests for same seat yield exactly $1$ success and $99$ rejections. |
| NFR-028 | Data Integrity | BR-040, BR-071, BR-073 | TC-NFR-028 | Relational FK constraints and API checks prevent hard deletion of financial/audit history. |
| NFR-029 | Data Integrity | BR-039, BR-046 | TC-NFR-029 | State transition tests verify independent transitions across Booking, Payment, Ticket, and Sync. |
| NFR-030 | Offline Sync | BR-061 | TC-NFR-030 | Hard browser reload while offline retains PWA shell, synced manifest, and `PENDING_SYNC` logs. |
| NFR-031 | Offline Sync | BR-064, BR-065 | TC-NFR-031 | Syncing conflicting devices preserves central record and creates $100\%$ of expected conflict rows. |
| NFR-032 | Privacy | BR-070 | TC-NFR-032 | Log & push payload inspection confirms PII masked; unauthorized roles cannot fetch passenger PII. |
| NFR-033 | Privacy | BR-059 | TC-NFR-033 | IndexedDB inspection confirms minimal boarding fields only and auto-purge $24\text{h}$ post-departure after sync. |
| NFR-034 | Accessibility | BR-074 | TC-NFR-034 | Screen-curtain TalkBack walkthrough completes search $\rightarrow$ seat hold $\rightarrow$ ticket view with zero unlabeled controls. |
| NFR-035 | Accessibility | — | TC-NFR-035 | Automated Lighthouse/axe-core audit on web dashboards scores $\ge 90$ with zero critical keyboard/ARIA errors. |
| NFR-036 | Accessibility | — | TC-NFR-036 | Contrast checker confirms $\ge 4.5:1$ text / $\ge 3:1$ UI contrast; grayscale view distinguishes all seat & ticket states. |
| NFR-037 | Accessibility | — | TC-NFR-037 | Setting Android font scale to $200\%$ on `360dp` screen causes zero clipped buttons; zero target-size violations ($< 48\text{dp}$). |