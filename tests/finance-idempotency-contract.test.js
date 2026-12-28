import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const worker=await readFile(new URL("../cloudflare/finance-worker/index.js",import.meta.url),"utf8");
const client=await readFile(new URL("../src/cloud/finance-d1-sync.js",import.meta.url),"utf8");
const migration=await readFile(new URL("../cloudflare/migrations/0001_initial_finance.sql",import.meta.url),"utf8");

test("Finance profile writes require a deterministic account-scoped idempotency key",()=>{
  assert.match(worker,/body\.operationId!=="string"\|\|!\/\^\[a-f0-9\]\{64\}\$\//);
  assert.match(worker,/SELECT operation_type,result_json FROM finance_sync_operations WHERE user_id=\?1 AND operation_id=\?2 AND currency=\?3/);
  assert.match(worker,/INSERT INTO finance_sync_operations\(user_id,operation_id,currency,operation_type,result_json\)/);
  assert.match(worker,/await env\.FINANCE_DB\.batch\(finalStatements\)/);
  assert.ok(worker.includes("DELETE FROM finance_sync_operations WHERE created_at<datetime('now','-90 days')"));
  assert.match(client,/checksum\(\{userId:signedInUserId,currency,revision,snapshot\}\)/);
  assert.match(client,/expectedRevision:revision,operationId/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_sync_operations/);
});

test("replayed successful Finance saves return the original result before staging a second write",()=>{
  const lookup=worker.indexOf("const priorOperation=await env.FINANCE_DB.prepare(");
  const staging=worker.indexOf("INSERT INTO finance_staging_uploads");
  const finalBatch=worker.indexOf("await env.FINANCE_DB.batch(finalStatements)");
  assert.ok(lookup>=0&&staging>lookup&&finalBatch>staging);
  assert.match(worker,/if\(priorOperation\)[\s\S]*?return response\(JSON\.parse\(priorOperation\.result_json\),200,ALLOWED_ORIGIN\)/);
});

test("initial and manual Finance backups are account-scoped and idempotent",()=>{
  assert.match(worker,/async function createManualBackup\(request,env,identity,currency\)/);
  assert.match(worker,/request\.headers\.get\("Idempotency-Key"\)/);
  assert.match(worker,/operation_type!=="manual_backup"/);
  assert.match(worker,/INSERT INTO finance_backups/);
  assert.match(worker,/INSERT INTO finance_audit_log/);
  assert.match(worker,/INSERT INTO finance_sync_operations\(user_id,operation_id,currency,operation_type,result_json\)[\s\S]*?'manual_backup'/);
  assert.match(client,/kind:"initial-backup"/);
  assert.match(client,/headers:\{"Idempotency-Key":backupOperationId\}/);
});
