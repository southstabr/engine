# Finance storage boundary

The current Finance path still uses temporary public adapters. The target architecture folds these adapters into the Obsidian Worker; do not create any new Finance Worker.

## Production request path

`Finance browser client → finance-api compatibility → Finance ingress → Obsidian → Finance module → southstabr_finance_clean (D1)`

The Finance client uses only:

`https://southstabr-finance-ingress.southstabr-api.workers.dev`

The Finance adapter does not connect to D1. It signs a service request and forwards it to Obsidian. Obsidian verifies the service signature, user assertion, active session, account scope, area entitlement, operation contract, capacity admission and replay protection before calling the Finance provider. The planned unified entry will move the adapter logic inside Obsidian without changing these authorization checks.

## Credential ownership

The D1 bindings, Finance encryption key, Core session assertion key, service HMAC secrets and Stripe webhook signing secret are held by the Obsidian Worker as protected bindings. Obsidian owns the database and service credentials. No database or service secret belongs in browser code or the Engine repository.

## Data and schema

Finance personal data is stored in the Cloudflare D1 database `southstabr_finance_clean`. Migration source remains under `Finance/cloudflare/migrations/` and is mirrored in the Obsidian deployment repository. The Personal Dictionary is separate and continues to store its content locally in the browser.

The previous D1 database `southstabr_finance` and its direct database Worker were removed. The compatibility Worker and the separate public adapters remain temporarily deployed. They must be retired only after the unified Obsidian route is live, all clients are switched, and production smoke tests pass.

## Operational rule

Only Obsidian may own database bindings and credentials. Engine changes to Finance persistence must target the Finance module contract, never a D1 binding, raw SQL client or additional Worker.
