# BusTicket Ethiopia — Decisions, Constraints, and Assumptions Register

**Document ID:** BTE-ODAR-1.1  
**Document Version:** 1.1 (All Baseline Decisions Locked)  
**Purpose:** Record all confirmed architectural decisions, approved operational assumptions, academic constraints, external dependencies, and finalized business policies governing BusTicket Ethiopia.

---

## 1. Confirmed Project Decisions & Approved Assumptions

| ID | Category | Statement | Status |
|---|---|---|---|
| **CD-01** | Confirmed Decision | Passenger platform is a Flutter mobile application. | **APPROVED / LOCKED** |
| **CD-02** | Confirmed Decision | Operator and Administrator platforms are web-based dashboards. | **APPROVED / LOCKED** |
| **CD-03** | Confirmed Decision | Backend stack is Node.js, NestJS, TypeScript; database is PostgreSQL. | **APPROVED / LOCKED** |
| **CD-04** | Confirmed Decision | Multi-operator architecture with strict logical data isolation. | **APPROVED / LOCKED** |
| **CD-05** | Confirmed Decision | Online payments via external gateway with mandatory backend verification. | **APPROVED / LOCKED** |
| **CD-06** | Confirmed Decision | Multi-passenger bookings generate one individual e-ticket and one unique QR code per passenger. | **APPROVED / LOCKED** |
| **CD-07** | Confirmed Decision | Direct origin-to-destination routes only (no intermediate stops in v1.0). | **APPROVED / LOCKED** |
| **CD-08** | Confirmed Decision | Staff verify tickets via camera-based QR scanning in the Operator Web Dashboard, with offline verification of pre-synchronized trips. | **APPROVED / LOCKED** |
| **ASM-01** | Approved Assumption | Target mobile deployment for v1.0 evaluation is **Android only** (iOS build out of scope). | **APPROVED / LOCKED** |
| **ASM-02** | Approved Assumption | Passenger-facing interfaces and core notifications shall support **both English (`en`) and Amharic (`am`)**, with embedded Ethiopic font rendering. | **APPROVED / LOCKED** |
| **ASM-03** | Approved Assumption | Bus fares are **flat per seat** on a given trip (no age-based discounts or seat-tier pricing in v1.0). | **APPROVED / LOCKED** |
| **ASM-04** | Approved Assumption | Operators possess valid legal transport licenses verified offline by System Administrators prior to platform approval. | **APPROVED / LOCKED** |
| **ASM-05** | Approved Assumption | Academic implementation integrates with a payment gateway **sandbox/test environment** rather than processing live Ethiopian Birr bank settlements. | **APPROVED / LOCKED** |
| **ASM-06** | Approved Assumption | Staff devices performing offline boarding have reasonably synchronized system clocks (within $\pm 5$ minutes of UTC) and use non-incognito modern browsers. | **APPROVED / LOCKED** |
| **ASM-07** | Approved Assumption | Core passenger flows shall support **blind and low-vision accessibility** via Android TalkBack semantics, accessible seat selection, and WCAG 2.1 AA web dashboard fundamentals. | **APPROVED / LOCKED** |

---

## 2. Academic Project Constraints and External Dependencies

* **Schedule Constraint (1-Month / 4-Week Delivery Window):** Implementation, integration, and testing are scoped to a **4-week capstone sprint** using a phased vertical-slice approach:
  * *Week 1:* System Architecture, PostgreSQL Schema, NestJS Core Auth/RBAC, Multi-Operator Isolation, Bus/Route/Trip Management.
  * *Week 2:* Trip Search, Atomic Seat Locking, Multi-Passenger Booking, Chapa Sandbox Payment + Webhook Verification, Individual Ed25519 QR Ticket Generation.
  * *Week 3:* Flutter Android Passenger App (English/Amharic + TalkBack Accessibility), Operator Web Dashboard Online/Offline PWA QR Verification & Sync Conflict Resolution.
  * *Week 4:* Cancellations/Refunds, Notifications (FCM + Email), Reports/Audit Logs, Concurrency & Accessibility Testing, and Deployment.
* **Payment Gateway Dependency:** Checkout UX, webhook payload format, signature verification, and refund handling depend on the **Chapa Sandbox API**.
* **Connectivity & Infrastructure Dependency:** Intercity bus terminals in Ethiopia may experience intermittent mobile data connectivity, making pre-departure manifest sync (FR-078) and PWA offline reliability (NFR-030) mandatory operational dependencies.
* **Notification Provider Dependency:** Push notification delivery depends on Firebase Cloud Messaging (FCM) and Google Play Services on passenger Android devices; secondary email delivery depends on an SMTP/transactional email sandbox.

---

## 3. Approved Business Policies (Task G — Finalized)

| Decision ID | Policy Area | Locked Policy Value (v1.1) | Impacted Specs | Status |
|---|---|---|---|---|
| **OD-001** | **Seat Hold Duration** | **$10$ minutes** | FR-045, FR-047, BR-028, NFR-010 | **APPROVED / LOCKED** |
| **OD-002** | **Max Passengers per Booking** | **$5$ passengers** | FR-044, BR-031 | **APPROVED / LOCKED** |
| **OD-003** | **Booking Cutoff Time** | **$1$ hour before departure** | FR-032, FR-037, FR-050, BR-022 | **APPROVED / LOCKED** |
| **OD-004** | **Passenger Cancellation Deadline** | **$24$ hours before departure** | FR-083, BR-066 | **APPROVED / LOCKED** |
| **OD-005** | **Refund Policy & Fee Schedule** | **Tiered:** $100\%$ if $\ge 48\text{h}$, $80\%$ if $24$–$48\text{h}$, $0\%$ if $< 24\text{h}$; **$100\%$** for operator-initiated trip cancellation. | FR-085, FR-086, BR-067 | **APPROVED / LOCKED** |
| **OD-006** | **External Payment Provider** | **Chapa (Sandbox)** | FR-054, FR-057, FR-058, FR-085 | **APPROVED / LOCKED** |
| **OD-007** | **Minimum Supported Android Version** | **Android 8.0 (API 26)** | NFR-024 | **APPROVED / LOCKED** |
| **OD-008** | **Offline Sync Conflict Resolution Policy** | **First-Timestamp-Wins + Mandatory Operator Manager Review** (`DUPLICATE_CONFLICT` / `CANCELLED_CONFLICT` preserved and flagged). | FR-081, FR-082, BR-065, NFR-031 | **APPROVED / LOCKED** |
| **OD-009** | **Multi-Passenger Cancellation Scope** | **Full-booking cancellation only (v1.0)** | FR-083, FR-084, FR-086, BR-066 | **APPROVED / LOCKED** |
| **OD-010** | **Secondary Notification Channel** | **Email (SMTP / transactional email sandbox)** alongside FCM push notifications. | FR-088 | **APPROVED / LOCKED** |