# Finance storage boundary

The legacy direct-D1 Worker `finance-api` has been retired and deleted from Cloudflare. Do not recreate or deploy it.

## Production request path

`Finance browser client → southstabr-finance-ingress → private Service Binding → southstabr-obsidian → Finance provider → southstabr_finance_clean (D1)`

The Finance client uses only:

`https://southstabr-obsidian.southstabr-api.workers.dev`

The Obsidian public entry validates the Finance request and internally signs its service request. The Finance module does not connect to D1. Obsidian verifies the service signature, user assertion, active session, account scope, area entitlement, operation contract, capacity admission and replay protection before calling the Finance provider.

## Credential ownership

The D1 bindings, Finance encryption key, Core session assertion key, service HMAC secrets and Stripe webhook signing secret are held by the Obsidian Worker as protected bindings. Obsidian owns the database and service credentials. No database or service secret belongs in browser code or the Engine repository.

## Data and schema

Finance personal data is stored in the Cloudflare D1 database `southstabr_finance_clean`. Migration source remains under `Finance/cloudflare/migrations/` and is mirrored in the Obsidian deployment repository. The Personal Dictionary is separate and continues to store its content locally in the browser.

The previous D1 database `southstabr_finance` and its direct Worker were removed. The new database was initialized from the current migrations; its production tables were checked and contain no old customer records.

## Operational rule

Only Obsidian may own database bindings and credentials. Engine changes to Finance persistence must target the Finance ingress contract, never a D1 binding, raw SQL client or separate Worker.
