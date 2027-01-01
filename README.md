# Development

Serve the Finance area over HTTP:

```sh
cd Finance && python3 -m http.server 4173
```

Open http://localhost:4173.

## Verification

```sh
cd Finance
npm test
npm run check
npm run test:e2e
```

## Technical documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Architecture history](docs/ARCHITECTURE_HISTORY.md)
- [Legacy feature inventory](docs/LEGACY_FEATURE_INVENTORY.md)
- [Legacy feature mapping](docs/LEGACY_FEATURE_MAPPING.md)
- [Historical audit](docs/HISTORICAL_AUDIT_2026_12_20.md)
- [Historical changelog](docs/HISTORICAL_CHANGELOG.md)

Do not replace the production entrypoint or extend the alternate application tree until the existing profile data has a tested, reversible migration path.

All changes and publication use the `main` branch.


## Obsidian authority and Finance boundary

Finance is an application area, not an identity authority. Its browser code requests a short-lived Finance access assertion from the shared Southstabr Core API, then sends Finance data operations to the dedicated Finance ingress. That ingress forwards requests to Obsidian using a private signed Service Binding. Obsidian validates the assertion, current account/session and Finance entitlement before executing operations against D1 #1.

The Engine repository must never verify Southstabr passwords, create or revoke Southstabr sessions, read identity tables, decide plan/family entitlements, process Stripe events, or receive D1 bindings. Never store credentials, session tokens, recovery codes, MFA material or financial records in ordinary cookies. Run the authority-boundary contract test with `npm test`.
