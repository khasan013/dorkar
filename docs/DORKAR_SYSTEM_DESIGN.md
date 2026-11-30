# Dorkar System Design

This document maps the current three-project repository to the new Dorkar architecture prompt. It is the phase-two target design; code implementation is staged to preserve current data and API consumers.

## Existing project baseline

- `frontend/`: React/Vite customer, restaurant, rider, and admin websites.
- `backend/`: Spring Boot API, MySQL/Flyway, Redis/H3 presence lookup, OSRM routing, and Nominatim geocoding.
- `Dorkar_AndroidApp/`: native Java Android app with customer, restaurant, and rider flows.
- The backend already has common service requests, partner applications, restaurant/menu data, rider presence, assignments, dispatch attempts, service pricing, notifications, payment preferences/cards, and admin logs.
- Current partner accounts use a shared partner role plus `partner_type`. A legacy `PARCEL_RIDER` type exists and conflicts with the new five-role model.
- Source migrations were inspected; a live production database was not queried.

## Canonical roles and access matrix

| Primary role | Website | Android | Server authority |
|---|---|---|---|
| ADMIN | Full management and monitoring | Not required | Admin scopes, further restricted by admin function |
| USER | Full customer services | Full customer services | Own requests/profile/payments only |
| RESTAURANT | Full restaurant operations | Full restaurant operations | Own restaurant/catalog/orders only |
| FOOD_DELIVERY_RIDER | Read-only earnings/history/performance | All food rider operations | Food assignments only; operations from verified Android client |
| RIDE_SHARING_RIDER | Read-only ride/parcel earnings/history/performance | Ride and parcel operations | Ride and parcel assignments only; operations from verified Android client |

No separate parcel rider role is created. Parcel requests remain a distinct service type but use the ride-sharing rider eligibility pool. During migration, existing `PARCEL_RIDER` accounts must be converted in place to ride-sharing rider accounts; do not create replacement users.

## Target domain model and relationships

```mermaid
erDiagram
    USERS ||--o{ SERVICE_REQUESTS : creates
    USERS ||--o{ PARTNER_APPLICATIONS : owns
    USERS ||--o| RIDER_PRESENCE : has
    USERS ||--o{ SAVED_LOCATIONS : saves
    USERS ||--o{ NOTIFICATIONS : receives
    RESTAURANTS ||--o{ MENU_ITEMS : offers
    RESTAURANTS ||--o{ RESTAURANT_OPERATING_HOURS : schedules
    RESTAURANTS ||--o{ FOOD_ORDERS : receives
    FOOD_ORDERS ||--|{ FOOD_ORDER_ITEMS : contains
    FOOD_ORDERS ||--o{ ASSIGNMENT_ATTEMPTS : dispatches
    RIDER_PROFILES ||--o{ RIDER_LOCATIONS : reports
    RIDER_PROFILES ||--o{ ASSIGNMENT_ATTEMPTS : receives
    SERVICE_REQUESTS ||--o{ PAYMENT_TRANSACTIONS : settles
    USERS ||--o{ PAYMENT_TRANSACTIONS : pays
    RIDER_PROFILES ||--o{ RIDER_EARNINGS : earns
```

The current schema has logical links that are not all enforced by foreign keys. Target migrations should add constraints/indexes additively, first checking existing records for orphans. Keep `service_requests` as the common request identity if useful, but move service-specific payloads from unvalidated text into typed food order, ride, and parcel records. Add auditable payment transactions, rider earnings/commission entries, delivery proof/OTP data, reviews, complaints, and an outbox/event record as required by completed workflows.

## Service status transitions

Food: `PENDING_RESTAURANT → ACCEPTED → PREPARING → READY_FOR_PICKUP → SEARCHING_RIDER → RIDER_ASSIGNED → RIDER_ARRIVED → PICKED_UP → ON_THE_WAY → DELIVERED`. Rejection, cancellation, and dispatch exhaustion are terminal outcomes; cancellation/refund rules depend on payment state.

Ride: `REQUESTED → SEARCHING_RIDER → RIDER_ASSIGNED → RIDER_ARRIVED → IN_PROGRESS → COMPLETED`; `CANCELLED` and `EXPIRED` are terminal. Payment status is independent and must not be inferred from `COMPLETED`.

Parcel: `REQUESTED → SEARCHING_RIDER → RIDER_ASSIGNED → RIDER_ARRIVED → PICKED_UP → IN_TRANSIT → DELIVERED`; `CANCELLED` and `EXPIRED` are terminal. Require a server-verified OTP or approved proof before delivery completion.

## Workflow outline

```mermaid
flowchart LR
    FC[Customer food order] --> RA[Restaurant accepts and prepares]
    RA --> FR[Food rider dispatch]
    FR --> FP[Pickup and delivery proof]
    FP --> FD[Customer and restaurant notified]
    RC[Customer ride request] --> RM[Ride rider matching]
    RM --> RR[Arrive, start, complete]
    PC[Customer parcel request] --> PM[Ride rider matching]
    PM --> PD[Pickup, OTP delivery]
    RR --> SET[Payment and earnings ledger]
    PD --> SET
    FD --> SET
```

All public customer and partner operations remain API-driven. Dispatch is server-owned and retryable; web/mobile clients display state and submit permitted actions but never calculate authoritative fare or assignment state.

## API plan

Retain existing `/api/v1` contracts where practical; add version-compatible DTO fields and additive endpoints rather than duplicating modules.

- **Food:** existing `/food/restaurants/nearby`, restaurant/menu, cart/checkout, orders, and `/restaurant/partner/**`; enforce GPS radius and approved/open/accepting filters in one backend query. Add explicit preparation/readiness transitions and rider assignment events.
- **Ride:** existing `/rides/estimate`, `/rides`, `/rides/{id}`, cancellation; add or formalize arrival/start/complete transitions and tracking read APIs.
- **Parcel:** existing `/parcels/estimate`, `/parcels`, read/cancel; use the RIDE matching pool and add pickup/delivery proof transitions.
- **Rider Android:** retain `/rider/dashboard`, `/availability`, `/location`, `/requests`, `/orders`, accept/decline/progress; restrict operations to the correct rider service and verified Android sessions.
- **Restaurant:** retain `/restaurant/partner/**` for both website and Android; enforce ownership and state machine server-side.
- **Admin:** retain `/admin/**`; add live authorized presence/assignment summaries, dispatch failure visibility, and dedicated pricing/earnings views with function-scoped admin permissions.
- **Notifications:** retain `/notifications`; publish workflow events through a transactional outbox, deliver to web real-time and Android push providers, and keep API reads authoritative.
- **Payments:** implement transaction initiation/callback verification, refunds, cash collection confirmation, and immutable ledger entries before showing settled totals.

## Rider matching and transaction rules

1. Determine service pool: FOOD → food riders; RIDE and PARCEL → ride-sharing riders.
2. Query fresh Redis/H3 candidates, validate the rider account and approved/enabled state in the database, and filter by online availability, supported service/vehicle, and no incompatible active assignment.
3. Rank by pickup travel ETA/distance and configurable policy; do not use stale GPS.
4. Persist a dispatch attempt with an idempotent request key and expiry. A background worker retries rejected/expired offers after restart.
5. Claim the request and reserve the rider atomically in one database transaction. Unique constraints/conditional updates protect both request and rider capacity.
6. Emit notifications only after commit via the outbox. Late acceptance returns the current assignment without creating a duplicate.

Availability should be an explicit state machine (`OFFLINE`, `ONLINE_AVAILABLE`, `REQUEST_PENDING`, `BUSY`, `SUSPENDED`), with presence freshness separate from account verification. Search radius, timeout, retry cap, category pricing, and commissions are admin configuration, not source constants.

## Migration plan

1. Add canonical role/service mappings and nullable typed detail/ledger columns or tables; do not drop existing records.
2. Preflight partner accounts and requests, record a mapping for existing `PARCEL_RIDER` accounts, then convert those accounts to the ride-sharing pool in place.
3. Backfill typed food/ride/parcel details from current request payloads; quarantine malformed rows for review rather than guessing.
4. Add indexes and foreign keys only after orphan checks; preserve current IDs and history.
5. Dual-read old and new fields temporarily, then switch consumers, monitor, and only later retire legacy fields in a separate migration.

## Implementation sequence

1. Reuse the completed phase-one audit and this design as the baseline.
2. Backend and database: canonical roles, authorization, service states, restaurant discovery, durable matching, payments/earnings, notifications.
3. Customer and restaurant web/Android: align to backend contracts and complete workflow states.
4. Rider Android: verified operations, location, request lifecycle, proof, and earnings.
5. Rider websites: read-only views; remove operational controls from server permissions as well as UI.
6. Admin website: live operations, pricing, account management, and financial reporting.
7. Verify role isolation, end-to-end workflows, concurrency, timeout/retry, location failure, and payment handling; document deployment/provider limits.

## Implementation status

- **Completed in the current slice:** removed parcel-only rider creation from the admin website; mapped legacy parcel rider accounts and applications into the ride-sharing pool with an additive Flyway migration; included parcel jobs in ride-rider matching; made the rider website a read-only activity/history view.
- **Not yet complete:** canonical authorization model across all five roles; backend-enforced Android-only rider mutations; complete service state transitions and durable dispatch retries; production restaurant discovery fixes; verified payment settlement and earnings ledger; notifications/outbox; complete web and Android workflow alignment; operational and security verification.
- **Android enforcement dependency:** the current shared JWT does not prove which client holds it. A client header or client-supplied JWT claim is forgeable. Before blocking web rider mutations, integrate a server-verified Android attestation flow (for example, Play Integrity with backend token verification) and preserve a migration path for existing app sessions.
- **Verification scope:** targeted ESLint for the modified rider and admin pages passes. The repository-wide lint still reports unrelated existing errors in other pages. The migration has not been run against a production database; preflight account counts and a backup are required before production rollout.

## Non-negotiable safety checks

- Never trust client fare, distance, rider ID, payment status, or completion claim.
- Separate service lifecycle from payment lifecycle.
- Enforce ownership and role checks on every protected API.
- Do not expose exact rider coordinates to unauthorized users.
- Do not let web rider credentials perform operations; use a server-verifiable Android app attestation/session claim rather than a spoofable request header.
- Do not delete production data, reset IDs, or mark provider integrations successful without verified callbacks.
