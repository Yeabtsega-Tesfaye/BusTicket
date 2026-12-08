# BusTicket Ethiopia

**Online Intercity Bus Ticketing and Management System**

BusTicket Ethiopia is a centralized, multi-operator intercity bus ticketing platform developed as a fourth-year Software Engineering capstone project. It connects passengers with independent Ethiopian transportation companies through a bilingual, screen-reader-accessible Android mobile application, web-based management dashboards, a NestJS/PostgreSQL backend, Chapa online payment integration, and offline-capable QR ticket verification.

**Current Status:** Design Baseline Complete (`v1.0-design-baseline`) — Requirements, Architecture, Database Schema, OpenAPI 3.0.3 Contract, and UML Models finalized.

---

## Core Capabilities

* **Multi-Operator Isolation:** Independent bus companies manage their own fleets, direct routes, trips, staff, manifests, and reports with strict JWT-enforced tenant separation.
* **Direct Intercity Trips:** Point-to-point origin-to-destination scheduling across centrally standardized bilingual Ethiopian cities and terminals.
* **Concurrency-Safe Multi-Passenger Booking:** Atomic PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) supports 1–5 passengers per booking with a 10-minute seat hold window and a 1-hour pre-departure booking cutoff.
* **Verified Online Payments:** Chapa Sandbox integration with HMAC-signed webhook verification, mandatory server-to-server transaction inquiry, idempotent callback handling, and late-payment reconciliation protection.
* **Individual Cryptographic E-Tickets:** Every traveler-seat pair receives a distinct electronic ticket with a unique Ed25519-signed QR code cached locally in the Flutter app for offline terminal presentation.
* **Online & Offline QR Boarding Verification:** Authorized staff scan tickets via browser WebRTC camera (or manual Ticket ID fallback) inside the Operator Web Dashboard, with PWA/IndexedDB offline verification, idempotent batch synchronization, and Operator Manager conflict reconciliation.
* **Full-Booking Cancellation & Tiered Refunds:** Passenger cancellations allowed up to 24 hours before departure (100% refund at $\ge 48$h, 80% refund at 24–48h, and 100% refund on operator-initiated trip cancellations).
* **Bilingual & Accessible by Design:** Full English (`en`) and Amharic (`am`) support in the passenger application and notifications, paired with Android TalkBack accessible seat-list navigation, audio/haptic cues, and WCAG 2.1 AA dashboard fundamentals.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Passenger Mobile App** | Flutter / Dart (Android API 26+, bilingual EN/AM, TalkBack) |
| **Operator & Admin Portals** | Web Dashboards (PWA + IndexedDB + WebRTC camera QR scanner) |
| **Backend API** | Node.js, NestJS, TypeScript (`strict: true`), OpenAPI 3.0.3 |
| **Database** | PostgreSQL 15+ (ACID transactions, row-level locking) |
| **Payment Gateway** | Chapa Payment Gateway (Sandbox) |
| **Notifications** | Firebase Cloud Messaging (FCM) + Transactional Email |
| **Modeling & Specs** | PlantUML (46 diagrams), IEEE 29148-aligned Markdown specs |

---

## Documentation Index

All engineering specifications, schemas, contracts, and UML models are organized under `docs/`.

### 1. Requirements Engineering
* [Software Requirements Specification (SRS)](docs/requirements/software_requirements_specification.md)
* [Business Rules Specification (BRS)](docs/requirements/business_rules_specification.md)
* [Requirements Traceability Matrix (RTM)](docs/requirements/requirements_traceability_matrix.md)
* [Outstanding Decisions & Assumptions Register (ODAR)](docs/requirements/outstanding_decisions_and_assumptions_register.md)

### 2. System Architecture & Database Design
* [Software Architecture Design Specification](docs/architecture/software_architecture_design_specification.md)
* [Database Design Specification](docs/database/database_design_specification.md)
* [Physical PostgreSQL Schema (`DDL`)](docs/database/physical_postgresql_schema.sql)

### 3. REST API & OpenAPI Contract
* [REST API Design Specification](docs/api/rest_api_design_specification.md)
* [OpenAPI 3.0.3 Specification (`YAML`)](docs/api/openapi_v1.yaml)

### 4. UML & Behavioral Modeling
* [Use Case Model Specification](docs/design/use_case_model_specification.md)
* [UML Activity Diagram Design Specification](docs/design/uml_activity_diagram_design_specification.md)
* [UML Sequence Diagram Design Specification](docs/design/uml_sequence_diagram_design_specification.md)
* [UML Class Diagram Specification](docs/design/uml_class_diagram_specification.md)
* [UML State Machine Diagrams Specification](docs/design/uml_state_machine_diagrams_specification.md)

### 5. Diagram Inventory (`46` Sources / `46` PDF Exports)

| Diagram Category | Count | PlantUML Sources | PDF Exports |
|---|---:|---|---|
| Use Case Diagrams | 4 | [`docs/diagrams/source/`](docs/diagrams/source/) (`use_case_01`–`04`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |
| Activity Diagrams | 10 | [`docs/diagrams/source/`](docs/diagrams/source/) (`activity_01`–`10`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |
| Sequence Diagrams | 18 | [`docs/diagrams/source/`](docs/diagrams/source/) (`sequence_01`–`18`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |
| Domain Class Diagram | 1 | [`docs/diagrams/source/class_01_domain_model.puml`](docs/diagrams/source/class_01_domain_model.puml) | [`class_01_domain_model.pdf`](docs/diagrams/exports/class_01_domain_model.pdf) |
| State Machine Diagrams | 5 | [`docs/diagrams/source/`](docs/diagrams/source/) (`state_machine_01`–`05`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |
| Conceptual & Logical ERDs | 2 | [`docs/diagrams/source/`](docs/diagrams/source/) (`erd_01`–`02`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |
| Architecture Diagrams | 6 | [`docs/diagrams/source/`](docs/diagrams/source/) (`architecture_01`–`06`) | [`docs/diagrams/exports/`](docs/diagrams/exports/) |

---

## Repository Structure

```text
BusTicket/
├── docs/
│   ├── api/            # REST API design spec & OpenAPI 3.0.3 YAML
│   ├── architecture/   # Software architecture design specification
│   ├── database/       # Database design specification & PostgreSQL DDL
│   ├── design/         # UML modeling specifications
│   ├── diagrams/
│   │   ├── exports/    # Rendered PDF diagrams (46 files)
│   │   └── source/     # Editable PlantUML sources (46 files)
│   └── requirements/   # SRS, BRS, RTM, and ODAR
├── apps/               # (Upcoming implementation phase)
│   ├── backend/        # NestJS + TypeScript REST API
│   ├── web/            # Operator & Administrator web dashboards
│   └── mobile/         # Flutter Android passenger application
├── .editorconfig
├── .gitignore
└── README.md
```

---

## Working with Design Artifacts

* **Viewing PlantUML Diagrams:** Open any `.puml` file in `docs/diagrams/source/` inside VS Code with the PlantUML extension installed and press `Alt + D`.
* **Inspecting the API Contract:** Load `docs/api/openapi_v1.yaml` in Swagger Editor, Postman, or Insomnia to inspect all 65 paths and 75 operations.
* **Testing the Database Schema:** Execute `docs/database/physical_postgresql_schema.sql` against a PostgreSQL 15+ database using `psql -f docs/database/physical_postgresql_schema.sql`.