# SOUTHSTABR Finance Cloudflare Worker

This Worker is the application API for Finance personal records. It uses the `southstabr_finance` D1 database through the `FINANCE_DB` binding.

## Data boundary

- Neon stores account identity, credentials, sessions, subscriptions and central product access only.
- Finance records and encrypted recovery snapshots are stored in Cloudflare D1.
- The Worker cryptographically verifies 120-second HS256 HUB-signed tokens for the `finance:readwrite` audience locally, then revalidates the active session, current entitlement and account restrictions with Southstabr Core before serving data. Legacy opaque tokens use the same Core verification endpoint during the transition.
- The browser must never send a claimed `user_id`; the Worker takes it only from the verified token.
- Individual profile records and backup snapshots are encrypted with AES-256-GCM before D1 persistence.
- The dicionary application is intentionally not connected to this Worker or D1.

## Cross-session write protection

- A signed session identifier is required for every Finance write.
- One active write lease is allowed per account across authenticated sessions. The lease covers profile saves, imports and manual backup creation; read-only requests remain available.
- A second session's write is rejected with HTTP 409 before staging or changing Finance records. A duplicate write in the same session is also rejected, but is not classified as a cross-session occurrence.
- Leases expire after 180 seconds to recover from abandoned requests and are released in `finally` after an operation completes.
- Verified cross-session conflicts are signed with the shared HUB secret and reported to Southstabr Core. The Core review workflow, not the Finance browser, decides whether an occurrence is confirmed.
- D1 migration `0004_write_concurrency.sql` creates the lease and durable conflict-evidence tables. `/health` remains unavailable until the migration and required secrets are ready.

## Endpoints

- `GET /health` — D1 readiness, no account data.
- `GET /v1/finance/profiles` — not yet exposed; profiles are fetched by currency.
- `GET /v1/finance/profile?currency=BRL` — returns the signed-in user's selected currency profile.
- `PUT /v1/finance/profile?currency=BRL` — versioned full-profile replacement with staging, optimistic revision checks and a pre-write backup.
- `GET /v1/finance/status?currency=BRL` — persisted revision, record count and last backup.
- `GET /v1/finance/backups?currency=BRL` — list the signed-in user's backups.
- `POST /v1/finance/backups?currency=BRL` — create a manual encrypted backup.
- `GET /v1/finance/backups/{backup_id}?currency=BRL` — read an encrypted backup after verifying ownership.

## Required bindings and secrets

- D1 binding: `FINANCE_DB`.
- `AUTH_TOKEN_SECRET`: shared only with the Neon HUB Function. Used to verify 120-second signed Finance tokens locally. The revocation and entitlement propagation window is bounded by token expiry.
- `FINANCE_DATA_ENCRYPTION_KEY`: 32-byte base64url key used for AES-256-GCM encryption at rest.

The worker is published at `https://finance-api.southstabr-api.workers.dev`.
