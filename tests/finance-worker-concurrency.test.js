import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {route} from "../cloudflare/finance-worker/index.js";

const SECRET="test-only-finance-signing-secret-with-more-than-32-bytes";
const USER_ID="3b241101-e2bb-4255-8caf-4136c566a962";
const ACTIVE_SESSION="8a5f1c42-8c77-4e7d-8c4d-7a5b7c2e3f10";
const REQUESTING_SESSION="9b6f1c42-8c77-4e7d-8c4d-7a5b7c2e3f11";
const OPERATION_ID="a".repeat(64);

function signedToken(sessionId){
  const now=Math.floor(Date.now()/1000);
  const header=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
  const payload=Buffer.from(JSON.stringify({
    iss:"southstabr-hub",aud:"southstabr-finance",
    sub:USER_ID,sid:sessionId,scope:"finance:readwrite",
    iat:now,exp:now+120,jti:randomUUID()
  })).toString("base64url");
  const input=header+"."+payload;
  return input+"."+createHmac("sha256",SECRET).update(input).digest("base64url");
}

function writeRequest(sessionId,operationId=OPERATION_ID){
  return new Request("https://finance-api.southstabr-api.workers.dev/v1/finance/profile?currency=BRL",{
    method:"PUT",
    headers:{
      Authorization:"Bearer "+signedToken(sessionId),
      Origin:"https://southstabr.github.io",
      "Content-Type":"application/json"
    },
    body:JSON.stringify({
      profile:{id:"profile-1",currency:"BRL"},
      collections:{},
      expectedRevision:0,
      operationId
    })
  });
}

function mockConflictEnvironment(activeSessionId=ACTIVE_SESSION){
  const queries=[];
  const env={
    AUTH_TOKEN_SECRET:SECRET,
    FINANCE_DATA_ENCRYPTION_KEY:Buffer.alloc(32,7).toString("base64url"),
    FINANCE_DB:{
      prepare(sql){
        return {
          sql,
          bind(...params){
            const entry={sql,params};queries.push(entry);
            return {
              sql,params,
              async first(){
                if(sql.includes("SELECT operation_type,result_json FROM finance_sync_operations"))return null;
                if(sql.includes("INSERT INTO finance_write_leases"))return null;
                if(sql.includes("SELECT session_id,operation_id,operation_type,currency,expires_at FROM finance_write_leases")){
                  return {session_id:activeSessionId,operation_id:"b".repeat(64),operation_type:"profile_save",currency:"BRL",expires_at:new Date(Date.now()+60000).toISOString()};
                }
                if(sql.includes("INSERT INTO finance_write_conflicts"))return {conflict_key:"conflict-key"};
                return null;
              },
              async all(){return {results:[]};},
              async run(){return {meta:{changes:1}};}
            };
          }
        };
      },
      async batch(statements){
        for(const statement of statements)queries.push({sql:statement.sql,params:statement.params||[]});
        return statements.map(()=>({meta:{changes:1}}));
      }
    }
  };
  return {env,queries};
}

test("a cross-session Finance write is blocked and reported as evidence to Core",async()=>{
  const {env,queries}=mockConflictEnvironment(ACTIVE_SESSION);
  const originalFetch=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    calls.push({url:String(url),options});
    if(String(url).endsWith("/finance/token/verify")){
      const token=String(options.headers.Authorization).replace(/^Bearer /,"");
      const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
      return new Response(JSON.stringify({authenticated:true,userId:claims.sub,sessionId:claims.sid,scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()}),{status:200,headers:{"Content-Type":"application/json"}});
    }
    if(String(url).endsWith("/commercial/write-conflict")){
      return new Response(JSON.stringify({ok:true,recorded:true}),{status:200,headers:{"Content-Type":"application/json"}});
    }
    throw new Error("Unexpected Core endpoint: "+url);
  };
  try{
    const response=await route(writeRequest(REQUESTING_SESSION),env);
    const body=await response.json();
    assert.equal(response.status,409);
    assert.equal(body.error,"concurrent_session_write");
    assert.equal(body.evidenceRecorded,true);
    assert.equal(body.evidenceReportStatus,"reported");
    assert.equal(calls.length,2);
    const conflictCall=calls.find(call=>call.url.endsWith("/commercial/write-conflict"));
    assert.ok(conflictCall);
    assert.ok(conflictCall.options.headers["X-Southstabr-Signature"]);
    assert.ok(queries.some(item=>item.sql.includes("INSERT INTO finance_write_conflicts")));
    assert.equal(queries.some(item=>item.sql.includes("INSERT INTO finance_record_staging")),false);
    assert.equal(queries.some(item=>item.sql.includes("DELETE FROM finance_records")),false);
  }finally{
    globalThis.fetch=originalFetch;
  }
});

test("a duplicate write from the same session is blocked without becoming a cross-session offence",async()=>{
  const {env,queries}=mockConflictEnvironment(REQUESTING_SESSION);
  const originalFetch=globalThis.fetch;
  let networkCalls=0;
  globalThis.fetch=async(url,options)=>{
    networkCalls+=1;
    if(String(url).endsWith("/finance/token/verify")){
      const token=String(options.headers.Authorization).replace(/^Bearer /,"");
      const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
      return new Response(JSON.stringify({authenticated:true,userId:claims.sub,sessionId:claims.sid,scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()}),{status:200});
    }
    throw new Error("same-session retry must not be reported as cross-session use");
  };
  try{
    const response=await route(writeRequest(REQUESTING_SESSION),env);
    const body=await response.json();
    assert.equal(response.status,409);
    assert.equal(body.error,"write_in_progress");
    assert.equal(networkCalls,1);
    assert.equal(queries.some(item=>item.sql.includes("INSERT INTO finance_write_conflicts")),false);
  }finally{
    globalThis.fetch=originalFetch;
  }
});

test("read-only profile requests do not acquire or inspect write leases",async()=>{
  const {env,queries}=mockConflictEnvironment();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(_url,options)=>{
    const token=String(options.headers.Authorization).replace(/^Bearer /,"");
    const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
    return new Response(JSON.stringify({authenticated:true,userId:claims.sub,sessionId:claims.sid,scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()}),{status:200});
  };
  try{
    const request=new Request("https://finance-api.southstabr-api.workers.dev/v1/finance/profile?currency=BRL",{
      headers:{Authorization:"Bearer "+signedToken(REQUESTING_SESSION),Origin:"https://southstabr.github.io"}
    });
    const response=await route(request,env);
    assert.equal(response.status,200);
    assert.equal(queries.some(item=>item.sql.includes("finance_write_leases")),false);
    assert.equal(queries.some(item=>item.sql.includes("finance_write_conflicts")),false);
  }finally{globalThis.fetch=originalFetch;}
});

test("the D1 migration creates expiring per-account leases and durable conflict evidence",async()=>{
  const {readFile}=await import("node:fs/promises");
  const migration=await readFile(new URL("../cloudflare/migrations/0004_write_concurrency.sql",import.meta.url),"utf8");
  const worker=await readFile(new URL("../cloudflare/finance-worker/index.js",import.meta.url),"utf8");
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_write_leases/);
  assert.match(migration,/user_id TEXT PRIMARY KEY NOT NULL/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS finance_write_conflicts/);
  assert.match(migration,/report_status TEXT NOT NULL DEFAULT 'pending'/);
  assert.match(migration,/2026_12_30_001/);
  assert.match(worker,/const WRITE_LEASE_MS = 180000/);
  assert.match(worker,/async function acquireWriteLease/);
  assert.match(worker,/async function releaseWriteLease/);
  assert.match(worker,/await releaseWriteLease\(env,identity,body\.operationId\)/);
  assert.match(worker,/await releaseWriteLease\(env,identity,operationId\)/);
});

test("Finance readiness fails closed until the concurrency migration is installed",async()=>{
  const {env}=mockConflictEnvironment();
  env.FINANCE_DB.prepare=sql=>{
    const statement={
      sql,
      async first(){
        if(sql==="SELECT 1")return {ok:1};
        if(sql.includes("SELECT version FROM finance_schema_migrations"))return {version:"2026_12_28_003"};
        return null;
      },
      async all(){return {results:[]};},
      async run(){return {meta:{changes:0}};},
      bind(){return statement;}
    };
    return statement;
  };
  const response=await route(new Request("https://finance-api.southstabr-api.workers.dev/health"),env);
  assert.equal(response.status,503);
  const body=await response.json();
  assert.equal(body.ok,false);
  assert.equal(body.schema,"incomplete");
});

test("Finance readiness reports ready only when every concurrency table and migration is present",async()=>{
  const {env}=mockConflictEnvironment();
  const required=[
    "finance_profiles","finance_records","finance_backups","finance_audit_log",
    "finance_staging_uploads","finance_record_staging","finance_schema_migrations",
    "finance_sync_operations","finance_write_leases","finance_write_conflicts"
  ];
  env.FINANCE_DB.prepare=sql=>{
    const statement={
      sql,
      async first(){
        if(sql==="SELECT 1")return {ok:1};
        if(sql.includes("SELECT version FROM finance_schema_migrations"))return {version:"2026_12_30_001"};
        return null;
      },
      async all(){return {results:required.map(name=>({name}))};},
      async run(){return {meta:{changes:0}};},
      bind(){return statement;}
    };
    return statement;
  };
  const response=await route(new Request("https://finance-api.southstabr-api.workers.dev/health"),env);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.schema,"ready");
});
