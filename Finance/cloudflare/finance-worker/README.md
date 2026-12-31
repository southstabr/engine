# SOUTHSTABR Finance Cloudflare Worker

This is the **legacy direct-D1 Worker**, not the final architecture. It currently serves Finance from `https://finance-api.southstabr-api.workers.dev` and owns the live `FINANCE_DB` binding. Keep it available until the Obsidian Finance ingress has been deployed, tested and switched over.

## Current live boundary (not yet cut over)

- This Worker still reads/writes D1 directly.
- Its `AUTH_TOKEN_SECRET` and `FINANCE_DATA_ENCRYPTION_KEY` bindings remain here; Cloudflare does not expose their values through metadata.
- The Engine browser client still points to this Worker.
- Do not remove these bindings or rotate the encryption key until the Obsidian replacement is verified and a complete D1/backup recovery test has passed.

## Target Obsidian boundary

- Finance browser client → Finance ingress → signed Cloudflare Service Binding → Obsidian `/v1/data/finance/execute` → Obsidian Finance provider → D1.
- Obsidian must verify the Core-issued short-lived user assertion, account scope, area entitlement and action policy before dispatching to D1.
- The browser never receives D1, encryption or service HMAC credentials.
- The Obsidian Finance ingress source exists in `southstabr/obsidian`, but is not deployed yet.

## Data boundary (legacy behavior)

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
- `AUTH_TOKEN_SECRET`: legacy shared secret with the Neon HUB Function. It remains here only until the signed Obsidian assertion path is deployed and tested.
- `FINANCE_DATA_ENCRYPTION_KEY`: 32-byte base64url key used for AES-256-GCM encryption at rest.

The legacy worker remains published at `https://finance-api.southstabr-api.workers.dev`. It is the current production bypass and must not be mistaken for the Obsidian ingress.
