import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const client=await readFile(new URL("../src/cloud/finance-d1-sync.js",import.meta.url),"utf8");
const migration=await readFile(new URL("../cloudflare/migrations/0001_initial_finance.sql",import.meta.url),"utf8");
const concurrencyMigration=await readFile(new URL("../cloudflare/migrations/0004_write_concurrency.sql",import.meta.url),"utf8");

test("Finance profile writes carry a deterministic idempotency key and expected revision through Obsidian",()=>{
  assert.match(client,/const FINANCE_API_URL = "https:\/\/southstabr-finance-ingress\.southstabr-api\.workers\.dev"/);
  assert.match(client,/async function checksum\(value\)/);
  assert.match(client,/const operationId=await checksum\(\{userId:signedInUserId,currency,revision,snapshot\}\)/);
  assert.match(client,/expectedRevision:revision,operationId/);
  assert.match(client,/const written=await financeRequest\("\/v1\/finance\/profile\?currency="/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_sync_operations/);
});

test("Finance schema contracts stay in migration source while browser code holds no database credentials",()=>{
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_profiles/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_records/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_backups/);
  assert.match(concurrencyMigration,/CREATE TABLE IF NOT EXISTS finance_write_leases/);
  assert.doesNotMatch(client,/FINANCE_DB|D1_DATABASE_ID|FINANCE_DATA_ENCRYPTION_KEY|AUTH_TOKEN_SECRET/);
  assert.doesNotMatch(client,/finance-api\.southstabr-api\.workers\.dev/);
});
