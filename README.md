# Finance

A manual personal-finance and household-planning workspace by SOUTHSTAR.

Finance is not a bank and does not connect to financial institutions, collect banking credentials or import live balances. People enter and manage their own records.

## Financial profiles

- One profile for BRL (Brazilian Real).
- One optional second profile for either USD (United States Dollar) or CAD (Canadian Dollar).
- Each profile has its own accounts, records, forecasts, grocery prices and household roster.
- Currency switching never converts or merges balances.
- Each profile can list up to seven household members, including its owner.

**Current sharing boundary:** household members are local labels used to attribute spending and responsibilities inside one Finance account. They are not separate login identities and do not grant access. The signed-in account owns the Finance profile; encrypted records are synchronised through the SOUTHSTAR HUB to Cloudflare D1 and can be loaded on another device after signing in to the same account. Cross-account sharing and invitations are not enabled.

## Household and grocery intelligence

- Attribute income, spending and bills to a household member.
- Allocate a spending record to one person or share its cost across active household members.
- Build dated grocery lists and record products, labels, stores, package sizes and prices.
- Compare equivalent unit prices (kg, g, litre, mL and count).
- Complete a shopping list as one confirmed expense; purchased products contribute their observed prices to history.
- Estimate an essential monthly basket using the household's own product prices and expected quantities.
- Use future grocery-list totals and the personal essential basket in the cash-flow forecast.

## Exchange-rate intelligence

Finance compares four independent reference sources for USD/BRL and CAD/BRL:

1. AwesomeAPI market midpoint (average of bid and ask).
2. Banco Central do Brasil PTAX reference (average of purchase and sale).
3. Frankfurter central-bank reference blend.
4. ExchangeRate-API daily reference rate.

Fresh observations within 3.5% of the median are averaged. Outliers, unavailable sources, publication dates, cache age and confidence are shown separately. A cached quote is never labelled as a newly fetched quote.

The World Bank household price-level indicator (PA.NUS.PRVT.PLI) is shown as an annual national comparison, with the United States = 100. It is not a live local price quote. Finance keeps this macro indicator separate from the household's own grocery-price history.

Exchange rates are informational estimates only. Actual bank, cash, card, remittance and exchange-counter rates may differ. External providers can fail or change their terms; Finance keeps the last cached observations and marks their age.

## Balance and planning rules

- Money is stored as integer cents.
- Tracked balances are calculated from manual opening account amounts, confirmed income, confirmed spending and internal transfers.
- Internal transfers affect the source and destination accounts but are not income or expense.
- Expected income, scheduled client visits, unpaid bills, subscriptions, future instalments and planned grocery lists remain forecasts.
- Marking a bill or instalment paid creates one confirmed expense.
- Marking a client visit received creates one confirmed income record.
- Completing a grocery list creates one confirmed expense for the purchased items and stores product-price observations.
- A planned or expected grocery basket does not affect the confirmed balance.
- Goals, reserves and planned purchases track progress without silently creating account movements.

## Local storage and backups

Financial profile records are stored separately in this browser's local storage. Export a profile backup regularly. Local storage is not a substitute for an external backup and does not sync household members across devices.

## Architecture and runtime

The production entrypoint is `index.html`, which checks HUB membership and then loads `src/Finance/app.js`. The runtime and data-migration boundaries are documented in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The alternate modular finance tree is not yet connected to the published entrypoint; do not extend both application trees or replace the live entrypoint until the current BRL/CAD profile records have a tested, reversible migration path. Historical architecture notes and import mappings are retained separately in [docs/ARCHITECTURE_HISTORY.md](docs/ARCHITECTURE_HISTORY.md), [docs/LEGACY_FEATURE_INVENTORY.md](docs/LEGACY_FEATURE_INVENTORY.md), and [docs/LEGACY_FEATURE_MAPPING.md](docs/LEGACY_FEATURE_MAPPING.md), [docs/HISTORICAL_AUDIT_2026_12_20.md](docs/HISTORICAL_AUDIT_2026_12_20.md), and [docs/HISTORICAL_CHANGELOG.md](docs/HISTORICAL_CHANGELOG.md). They are historical/migration records, not additional runtime implementations.

All current development and publication use the `main` branch.

## Run locally

Serve the repository over HTTP:

```sh
python3 -m http.server 4173
```

Open http://localhost:4173. The SOUTHSTAR HUB access check exempts localhost for development.

## Verification

```sh
npm test
npm run check
npm run test:e2e
```
