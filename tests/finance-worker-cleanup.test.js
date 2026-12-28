import test from "node:test";
import assert from "node:assert/strict";
import {cleanupStaleStaging,reconcileOrphanedFinanceRows} from "../cloudflare/finance-worker/index.js";

test("stale staging cleanup is bounded, batched and restricted to incomplete staging rows",async()=>{
  const now=Date.parse("2026-12-28T12:00:00.000Z");
  const statements=[];
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(value){return {sql,params:[value]};}};},
    async batch(items){statements.push(...items);return [{meta:{changes:1}},{meta:{changes:3}},{meta:{changes:1}},{meta:{changes:1}}];}
  }};
  const result=await cleanupStaleStaging(env,now);
  assert.equal(result.auditEvents,1);
  assert.equal(result.deletedRecords,3);
  assert.equal(result.deletedUploads,1);
  assert.equal(result.cutoff,"2026-12-27T12:00:00.000Z");
  assert.equal(statements.length,4);
  assert.equal(result.deletedIdempotencyKeys,0);
  assert.match(statements[0].sql,/INSERT INTO finance_audit_log/);
  assert.match(statements[0].sql,/stale_staging_cleaned/);
  assert.match(statements[1].sql,/DELETE FROM finance_record_staging/);
  assert.match(statements[1].sql,/created_at<\?1/);
  assert.match(statements[2].sql,/DELETE FROM finance_staging_uploads/);
  assert.match(statements[2].sql,/created_at<\?1/);
  assert.match(statements[3].sql,/DELETE FROM finance_sync_operations/);
  assert.match(statements[3].sql,/90 days/);
  assert.doesNotMatch(statements.map(item=>item.sql).join(" "),/DELETE FROM finance_(profiles|records|backups|audit_log)/);
  assert.deepEqual(statements.slice(0,3).map(item=>item.params[0]),[result.cutoff,result.cutoff,result.cutoff]);
});

test("staging cleanup is safe to repeat when no expired uploads remain",async()=>{
  let calls=0;
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(value){return {sql,params:[value]};}};},
    async batch(items){calls+=1;return items.map(()=>({meta:{changes:0}}));}
  }};
  const first=await cleanupStaleStaging(env,Date.parse("2026-12-28T12:00:00.000Z"));
  const second=await cleanupStaleStaging(env,Date.parse("2026-12-28T12:15:00.000Z"));
  assert.equal(first.deletedRecords,0);
  assert.equal(first.deletedUploads,0);
  assert.equal(second.deletedRecords,0);
  assert.equal(second.deletedUploads,0);
  assert.equal(calls,2);
});

test("daily orphan reconciliation audits before deleting only structurally orphaned operational rows",async()=>{
  const now=Date.parse("2026-12-28T12:00:00.000Z");
  const statements=[];
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(...params){return {sql,params};}};},
    async batch(items){
      statements.push(...items);
      return Array.from({length:items.length},(_,index)=>({meta:{changes:index<4?0:[2,1,0,0][index-4]}}));
    }
  }};
  const result=await reconcileOrphanedFinanceRows(env,now);
  assert.equal(result.cutoffStaging,"2026-12-27T12:00:00.000Z");
  assert.equal(result.cutoffAutomaticBackups,"2026-09-29T12:00:00.000Z");
  assert.equal(result.deletedStagingRecords,2);
  assert.equal(result.deletedFinanceRecords,1);
  assert.equal(result.deletedStagingUploads,0);
  assert.equal(result.deletedAutomaticBackups,0);
  assert.equal(statements.length,8);
  assert.equal(statements.slice(0,4).every(item=>item.sql.startsWith("INSERT INTO finance_audit_log")),true);
  assert.match(statements[0].sql,/LEFT JOIN finance_staging_uploads/);
  assert.match(statements[1].sql,/LEFT JOIN finance_profiles/);
  assert.match(statements[2].sql,/created_at<\?1/);
  assert.deepEqual(statements[2].params,[result.cutoffStaging]);
  assert.match(statements[3].sql,/backup_type='automatic'/);
  assert.deepEqual(statements[3].params,[result.cutoffAutomaticBackups]);
  assert.match(statements[4].sql,/DELETE FROM finance_record_staging/);
  assert.match(statements[5].sql,/DELETE FROM finance_records/);
  assert.match(statements[6].sql,/DELETE FROM finance_staging_uploads/);
  assert.match(statements[7].sql,/DELETE FROM finance_backups/);
  assert.match(statements[7].sql,/backup_type='automatic'/);
  assert.doesNotMatch(statements.map(item=>item.sql).join(" "),/DELETE FROM finance_(profiles|audit_log|sync_operations)/);
});

test("daily orphan reconciliation is idempotent when no orphaned rows exist",async()=>{
  let calls=0;
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(...params){return {sql,params};}};},
    async batch(items){calls+=1;return items.map(()=>({meta:{changes:0}}));}
  }};
  const first=await reconcileOrphanedFinanceRows(env,Date.parse("2026-12-28T12:00:00.000Z"));
  const second=await reconcileOrphanedFinanceRows(env,Date.parse("2026-12-29T12:00:00.000Z"));
  assert.deepEqual(
    [first.deletedStagingRecords,first.deletedFinanceRecords,first.deletedStagingUploads,first.deletedAutomaticBackups],
    [0,0,0,0]
  );
  assert.deepEqual(
    [second.deletedStagingRecords,second.deletedFinanceRecords,second.deletedStagingUploads,second.deletedAutomaticBackups],
    [0,0,0,0]
  );
  assert.equal(calls,2);
});
