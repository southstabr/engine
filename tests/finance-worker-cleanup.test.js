import test from "node:test";
import assert from "node:assert/strict";
import {cleanupStaleStaging} from "../cloudflare/finance-worker/index.js";

test("stale staging cleanup is bounded, batched and restricted to incomplete staging rows",async()=>{
  const now=Date.parse("2026-12-28T12:00:00.000Z");
  const statements=[];
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(value){return {sql,params:[value]};}};},
    async batch(items){statements.push(...items);return [{meta:{changes:3}},{meta:{changes:1}}];}
  }};
  const result=await cleanupStaleStaging(env,now);
  assert.equal(result.deletedRecords,3);
  assert.equal(result.deletedUploads,1);
  assert.equal(result.cutoff,"2026-12-28T11:45:00.000Z");
  assert.equal(statements.length,2);
  assert.match(statements[0].sql,/DELETE FROM finance_record_staging/);
  assert.match(statements[0].sql,/created_at<\?1/);
  assert.match(statements[1].sql,/DELETE FROM finance_staging_uploads/);
  assert.match(statements[1].sql,/created_at<\?1/);
  assert.doesNotMatch(statements.map(item=>item.sql).join(" "),/DELETE FROM finance_(profiles|records|backups|audit_log)/);
  assert.deepEqual(statements.map(item=>item.params[0]),[result.cutoff,result.cutoff]);
});

test("staging cleanup is safe to repeat when no expired uploads remain",async()=>{
  let calls=0;
  const env={FINANCE_DB:{
    prepare(sql){return {sql,bind(value){return {sql,params:[value]};}};},
    async batch(){calls+=1;return [{meta:{changes:0}},{meta:{changes:0}}];}
  }};
  const first=await cleanupStaleStaging(env,Date.parse("2026-12-28T12:00:00.000Z"));
  const second=await cleanupStaleStaging(env,Date.parse("2026-12-28T12:15:00.000Z"));
  assert.equal(first.deletedRecords,0);
  assert.equal(first.deletedUploads,0);
  assert.equal(second.deletedRecords,0);
  assert.equal(second.deletedUploads,0);
  assert.equal(calls,2);
});
