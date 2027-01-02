# Finance storage boundary

Finance has no standalone Worker. Its public adapter is internal to Obsidian, which is the sole Finance entrypoint and authority. Do not create any new Finance Worker.

## Production request path

`Finance browser client → Obsidian public Worker → internal Finance adapter → signed authorization and policy checks → Finance module → southstabr_finance_clean (D1)`

The Finance client uses only:

`https://southstabr-obsidian.southstabr-api.workers.dev`

The internal Finance adapter does not connect to D1 directly from the browser. Obsidian validates the user assertion, active session, account scope, area entitlement, operation contract, capacity admission and replay protection before calling the Finance provider. The adapter and provider execute inside the Obsidian Worker; the D1 binding and encryption key remain private to it.

## Credential ownership

The D1 bindings, Finance encryption key, Core session assertion key, service HMAC secrets and Stripe webhook signing secret are held by the Obsidian Worker as protected bindings. Obsidian owns the database and service credentials. No database or service secret belongs in browser code or the Engine repository.

## Data and schema

Finance personal data is stored in the Cloudflare D1 database `southstabr_finance_clean`. Migration source remains under `Finance/cloudflare/migrations/` and is mirrored in the Obsidian deployment repository. The Personal Dictionary is separate and continues to store its content locally in the browser.

The previous D1 database `southstabr_finance` and its direct database Worker were removed. The former `finance-api` compatibility Worker and `southstabr-finance-ingress` public Worker have been retired. The production account now retains only `southstabr-core-ingress` and `southstabr-obsidian`.

## Operational rule

Only Obsidian may own database bindings and credentials. Engine changes to Finance persistence must target the Finance module contract, never a D1 binding, raw SQL client or additional Worker.
