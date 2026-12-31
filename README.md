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
