# BusTicket Ethiopia — UI/UX Design Specification

**Document ID:** BTE-UIUX-1.1  
**Document Version:** 1.1 (Aligned with SRS v1.1, BRS v1.1, RTM v1.1, and ODAR v1.1)  
**Product Name:** BusTicket Ethiopia (`ባስ ቲኬት ኢትዮጵያ`)  
**Interactive Prototype (Live Embed):** [https://sites.google.com/view/busticketethiopiauiuxdesignsys/full-page-embed](https://sites.google.com/view/busticketethiopiauiuxdesignsys/full-page-embed)  
**Reference Implementation:** `BusTicketEthiopiaShowcase.jsx`

---

## 1. Visual Design Direction

**Philosophy:** *Simple. Modern. Premium. Clean. Stylish. Intuitive.*

BusTicket Ethiopia is designed as a commercial-grade travel-tech and SaaS platform—avoiding overcrowded admin templates, excessive card nesting, neon gradients, or outdated portal aesthetics.

### Core Principles
* **Restrained Visual Hierarchy:** Generous whitespace, clear heading-to-body contrast, and unmistakable distinction between primary actions and secondary metadata.
* **Subtle Surfaces:** Clean white surfaces (`#FFFFFF`) over a cool neutral canvas (`#F6F8FA`) with crisp `1px` borders (`#CBD5E1` / `#E2E8F0`) and minimal elevation.
* **Color Independence (NFR-036):** Every operational, seat, booking, payment, and offline sync state combines **color + icon + readable text label**.
* **Platform Intentionality:** Three role-separated interfaces sharing one unified design system while respecting each platform's ergonomic and operational needs.

---

## 2. Brand Identity & Color System

### 2.1 Geometric Logo
A minimal geometric emblem combining a route path, directional arrow, and bus wheels inside a rounded square (`rx="9"`). Available in **Light Lockup** (Highland Teal badge on `#FFFFFF`) and **Dark Lockup** (White badge on `#0F1E2E`).

### 2.2 Color Tokens & WCAG 2.1 AA Contrast

| Token | Hex | Role / Usage | Contrast (on `#FFFFFF`) |
|---|---|---|---|
| **Primary — Highland Teal** | `#0F5C5C` | Primary CTAs, active navigation, brand identity, selected seats | `7.8:1` (AAA) |
| **Primary Hover** | `#0B4646` | Primary button hover/pressed state | `10.6:1` (AAA) |
| **Primary Soft Surface** | `#EAF3F3` | Selected navigation pill, active list item tint | — |
| **Secondary — Warm Ochre** | `#C88A1E` | Restrained highlights, hold countdown accent, admin pending badges | `3.1:1` (UI) |
| **Admin Governance Accent** | `#0F1E2E` | System Administrator dark slate/navy sidebar | `16.8:1` (AAA) |
| **Canvas Background** | `#F6F8FA` | Primary page and mobile app background | Base |
| **Surface** | `#FFFFFF` | Cards, tables, inputs, modals, digital boarding passes | Base |
| **Main Text** | `#0F172A` | Headings, primary data, table values | `17.4:1` (AAA) |
| **Secondary Text** | `#475569` | Captions, helper text, metadata, table headers | `7.5:1` (AAA) |
| **Borders** | `#CBD5E1` | Input borders, subtle dividers, card strokes | — |
| **Semantic Success** | `#047857` / `#ECFDF5` | `VALID`, `CONFIRMED`, `SUCCESSFUL`, `ONLINE`, `SYNCED` | `> 4.5:1` (AA) |
| **Semantic Warning** | `#B45309` / `#FFFBEB` | `OFFLINE`, `PENDING_SYNC`, `HELD`, `PENDING_PAYMENT` | `> 4.5:1` (AA) |
| **Semantic Error** | `#B91C1C` / `#FEF2F2` | `INVALID`, `CANCELLED`, `FAILED`, `DUPLICATE_CONFLICT` | `> 4.5:1` (AA) |

*Note: Light theme is the primary design direction across all three platforms.*

---

## 3. Typography, Spacing & Radii System

### 3.1 Font Families
* **English UI:** `Plus Jakarta Sans` (headings/UI) with `Inter` fallback.
* **Amharic UI (`am`):** `Noto Sans Ethiopic` embedded across Flutter Android and Web to guarantee zero missing-glyph boxes (`NFR-018`).
* **Technical Identifiers:** `JetBrains Mono` strictly for Booking References (`BTE-2026-9041`), Ticket IDs (`TKT-ET-774101`), Bus Plates (`ET-3-A48219`), Timestamps (`05:30 EAT`), and Countdown Timers (`09:59`).

### 3.2 Spacing & Radii
* **Spacing Scale:** `4px` base grid (`4`, `8`, `12`, `16`, `20`, `24`, `32`, `40`).
* **Border Radii:** Inputs & buttons (`8px`), Cards & modals (`12px`), Status badges (`6px`), Mobile bottom sheets (`16px`).
* **Touch Targets (`NFR-037`):** Minimum `48dp × 48dp` for all interactive controls in the Flutter Android app; minimum `36px–40px` height for desktop web controls.

---

## 4. Reusable Component Library & State Matrix

### 4.1 Core Components
* **Buttons:** Primary (`#0F5C5C`), Secondary (White + `#CBD5E1` border), Tertiary Ghost, Destructive (`#B91C1C`), Disabled, and Loading state with inline spinner.
* **Inputs & Selectors:** Text fields, bilingual searchable location dropdowns, EAT date/time pickers, segmented controls (`Visual Map` vs. `Accessible List`).
* **Data Display:** Clean cards (`1px` border, light shadow), semantic data tables with sticky headers, filter bars, and read-only ledger banners.
* **Overlays:** Confirmation dialogs (mandatory for destructive actions and policy updates), Chapa Sandbox checkout modal, and Full-Screen High-Brightness QR modal.
* **Feedback States:** Loading skeletons/spinners, explicit empty states (`FR-039`), actionable bilingual error banners (`NFR-017`), and non-blocking toasts.

### 4.2 Domain State Badges (Icon + Text + Color)
* **Connectivity & Sync:** `ONLINE`, `OFFLINE`, `PENDING_SYNC`, `SYNCED`, `DUPLICATE_CONFLICT`, `CANCELLED_CONFLICT`, `RESOLVED`.
* **Booking Lifecycle (`BR-039`):** `PENDING_PAYMENT`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `COMPLETED`.
* **Payment Lifecycle (Decoupled from Booking):** `PENDING`, `SUCCESSFUL`, `FAILED`, `RECONCILIATION_REQUIRED`, `PARTIALLY_REFUNDED`, `REFUNDED`.
* **Ticket Lifecycle:** `ACTIVE`, `USED`, `CANCELLED`, `EXPIRED`.

---

## 5. Platform Screen Inventories

### 5.1 Passenger Android Application — Flutter (19 Screens)
*Foundation:* Customized Material 3 with 4-tab bottom navigation (`Search`, `Bookings`, `Tickets`, `Profile`).

1. **Splash & Onboarding** (Language selection `EN` / `አማርኛ`, direct-route value prop)
2. **Login & Registration** (Email/phone auth, password recovery)
3. **Passenger Home & Trip Search** (Origin, Destination, Swap button, EAT Date, Popular Direct Corridors)
4. **Origin & Destination Selection** (Bilingual standardized locations `BR-009`)
5. **Search Results** (Clean comparison cards: operator, class, `Direct` badge, EAT times, ETB flat fare, available seats, filter/sort, empty state)
6. **Trip Details** (Timeline, 1-hour booking cutoff notice `OD-003`, tiered cancellation policy `OD-005`)
7. **Bus Information** (Model, unique plate number, amenities)
8. **Interactive Seat Selection** (Visual 2×2 map + Accessible Linear List `FR-103`, 1–5 seat limit `OD-002`, live 10-min hold timer `OD-001`)
9. **Passenger Information Entry** (1-to-1 traveler full name, phone, optional ID per held seat `BR-037`)
10. **Booking Summary** (Decoupled Booking & Payment statuses `BR-039`, itemized ETB total)
11. **Chapa Payment Initiation & Verification** (Hosted checkout handoff `BR-042`, zero stored card/PIN data `NFR-006`)
12. **Payment Success & Failure** (Retryable `FAILED` state within hold; `RECONCILIATION_REQUIRED` banner for late verified payments `BR-048`)
13. **Booking Confirmation** (Parent booking ref + link to individual e-tickets)
14. **Individual E-Ticket** (Digital boarding pass per traveler `BR-050`, swipeable/tabbed, `Available Offline` badge `FR-065`)
15. **Full-Screen QR Ticket** (High-brightness, high-contrast QR + large monospace Ticket ID `FR-104`)
16. **Booking History & Details** (Status filter tabs, traveler-seat list, separate booking/payment status)
17. **Cancellation & Refund Status** (Full-booking cancellation only `OD-009`, ≥24h deadline `OD-004`, tiered 100%/80%/0% refund tracker)
18. **Notifications** (Bilingual lifecycle inbox: confirmation, reschedule, cancellation, refund)
19. **Profile & Settings** (Profile edit, persistent `EN`/`AM` language switcher `FR-106`, logout)

### 5.2 Operator Web Dashboard — React (20 Screens)
*Foundation:* Multi-operator isolated workspace (`BR-005`) with clean sidebar, compact top bar (Online/Offline & Pending Sync badges), and responsive mobile-terminal mode.

1. **Operator Login**
2. **Overview Dashboard** (4 focused KPIs + Today's Active Trips table with quick `Open Scanner` & `Manifest` actions)
3. **Bus Management** (Plate, model, capacity, operational status)
4. **Add / Edit Bus**
5. **Seat Layout Configuration** (2D grid builder with immutable lock indicator when future bookings exist `BR-012`)
6. **Route Management** (Direct origin-to-destination routes only `BR-013`)
7. **Trip Management** (`DRAFT`, `PUBLISHED`, `DEPARTED`, `COMPLETED`, `CANCELLED`)
8. **Create / Edit Trip** (Flat ETB fare, EAT schedule, bus overlap validation `BR-017`)
9. **Trip Calendar**
10. **Booking Management** (Operator-scoped bookings)
11. **Passenger Manifest** (Live boarding status + CSV/PDF export `FR-092`)
12. **Staff Management** (Create/deactivate staff, assign to specific trips `FR-017`)
13. **QR Verification Scanner** (Distraction-free HTTPS WebRTC camera viewfinder, unmistakable `VALID`/`INVALID` banners, distinct Web Audio tones `FR-105`, manual Ticket ID fallback `FR-069`)
14. **Offline Verification** (Local Ed25519 signature check ≤300ms `NFR-009`, `ALREADY_SCANNED_LOCALLY` guard `BR-062`)
15. **Offline Manifest Synchronization** (Download scoped trip package + public key `FR-078`)
16. **Synchronization Status** (IndexedDB `PENDING_SYNC` log, `Sync Now` batch upload, logout guard modal `FR-077`)
17. **Conflict Reconciliation** (`DUPLICATE_CONFLICT` & `CANCELLED_CONFLICT` review under First-Timestamp-Wins + Mandatory Manager Review `OD-008`)
18. **Revenue Reports** (Gross Confirmed, Completed Refunds, Net Revenue derived from immutable ledger `BR-071`)
19. **Occupancy Reports**
20. **Operator Settings** (Company profile metadata `FR-012`)

### 5.3 System Administrator Dashboard — React (14 Screens)
*Foundation:* Platform-wide governance interface (`BR-006`) with distinct Deep Slate/Navy (`#0F1E2E`) sidebar.

1. **Administrator Login**
2. **Platform Overview** (Pending approvals, active operators, daily trips, reconciliation alerts `FR-095`)
3. **Operator Approvals** (Onboarding queue, offline license checklist `ASM-04`, approve/reject with mandatory reason `FR-011`)
4. **Operators Directory** (View, suspend, reactivate `FR-013`)
5. **Passengers Directory** (Search, suspend, reactivate `FR-009`)
6. **Administrators Management** (Create/deactivate peer admins; block self-deactivation of last active admin `FR-098`)
7. **Bilingual Locations Management** (`name_en`, `name_am`, region, terminal, active/inactive `FR-023`)
8. **Payments Monitor** (Explicit `Read-Only Financial Ledger` banner, `RECONCILIATION_REQUIRED` filter `FR-096`)
9. **Refunds Monitor**
10. **Platform Bookings Directory**
11. **Platform-Wide Reports** (Aggregated & operator-comparative metrics `FR-093`)
12. **Audit Logs** (Append-only immutable viewer `FR-102`, filterable by date, actor, operator, action)
13. **Platform Policies** (Configurable `OD-001`–`OD-005` parameters with confirmation modal & audit trail `FR-097`)
14. **System Settings**

---

## 6. Interactive Prototype Flows

All four primary workflows are testable in the live prototype ([full-page embed](https://sites.google.com/view/busticketethiopiauiuxdesignsys/full-page-embed)):

1. **Flow 1 — Passenger Booking:** `Home` → `Search Results` → `Trip Details` → `Seat Selection (Map/List)` → `Passenger Info` → `Booking Summary` → `Chapa Checkout` → `Individual E-Ticket` → `Full-Screen QR`.
2. **Flow 2 — Cancellation & Refund:** `Bookings` → `Booking Details` → `Cancel Entire Booking Modal` → `Tiered Refund Status`.
3. **Flow 3 — Operator Boarding & Offline Sync:** `Download Offline Package` → `Toggle Offline` → `QR Scanner (Valid/Invalid Audio + Visual)` → `IndexedDB Queue` → `Reconnect & Sync` → `Conflict Reconciliation`.
4. **Flow 4 — Admin Governance:** `Overview` → `Operator Approvals` → `Platform Policy Configuration` → `Immutable Audit Log Verification`.

---

## 7. Bilingual & Accessibility Specifications

* **Bilingual Layout Resilience (`FR-106`, `FR-107`):** Flexible button widths, wrapped table headers, and `Noto Sans Ethiopic` line-height adjustments ensure zero clipping when switching between English (`en`) and Amharic (`am`).
* **Android TalkBack (`FR-103`, `FR-104`, `FR-105`, `NFR-034`):**
  * Linear seat-list mode announces `"Row 2, Seat 2A, Window, Available"`.
  * Live-region announcements trigger at `2:00` and `0:30` remaining on seat holds.
  * E-ticket screen exposes character-by-character readable Ticket ID and full-screen high-brightness QR mode.
* **Web WCAG 2.1 AA (`NFR-035`, `NFR-036`):** Semantic landmarks (`<header>`, `<nav>`, `<aside>`, `<main>`), visible `2px` `#0F5C5C` focus rings, keyboard-navigable tables and dialogs, and `≥ 4.5:1` text contrast.
* **Responsive Breakpoints (`NFR-024`, `NFR-025`, `NFR-037`):**
  * Android Mobile: `360dp`–`600dp` with up to `200%` system font scaling.
  * Web Dashboards: Desktop (`≥ 1280px`), Tablet (`768px`–`1279px`), and Mobile Terminal (`375px`–`767px`, optimized for terminal staff QR scanning).