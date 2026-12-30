import test,{after} from "node:test";
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {route} from "../cloudflare/finance-worker/index.js";

const SECRET="test-only-finance-signing-secret-with-more-than-32-bytes";
const USER_A="3b241101-e2bb-4255-8caf-4136c566a962";
const USER_B="8a5f1c42-8c77-4e7d-8c4d-7a5b7c2e3f10";
const USER_ATTACKER="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ENCRYPTION_KEY=Buffer.alloc(32,7).toString("base64url");
const originalFetch=globalThis.fetch;
globalThis.fetch=async(_url,options)=>{
  const token=String(options?.headers?.Authorization||"").replace(/^Bearer /,"");
  const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
  return new Response(JSON.stringify({
    authenticated:true,userId:claims.sub,sessionId:claims.sid,
    scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()
  }),{status:200,headers:{"Content-Type":"application/json"}});
};
after(()=>{globalThis.fetch=originalFetch;});

function signedToken(userId){
  const now=Math.floor(Date.now()/1000);
  const header=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
  const payload=Buffer.from(JSON.stringify({
    iss:"southstabr-hub",aud:"southstabr-finance",
    sub:userId,sid:randomUUID(),scope:"finance:readwrite",
    iat:now,exp:now+120,jti:randomUUID()
  })).toString("base64url");
  const input=header+"."+payload;
  return input+"."+createHmac("sha256",SECRET).update(input).digest("base64url");
}

function mockEnv(){
  const queries=[];
  const env={
    AUTH_TOKEN_SECRET:SECRET,
    FINANCE_DATA_ENCRYPTION_KEY:ENCRYPTION_KEY,
    FINANCE_DB:{
      prepare(sql){
        return {
          sql,
          bind(...params){
            return {
              sql,params,
              async first(){queries.push({sql,params});return null;},
              async all(){queries.push({sql,params});return {results:[]};},
              async run(){queries.push({sql,params});return {meta:{changes:0}};}
            };
          }
        };
      },
      async batch(statements){
        for(const statement of statements)queries.push({sql:statement.sql,params:statement.params||[]});
        return statements.map(()=>({meta:{changes:0}}));
      }
    }
  };
  return {env,queries};
}

function profileRequest(userId,extraQuery=""){
  const token=signedToken(userId);
  return new Request(
    "https://finance-api.southstabr-api.workers.dev/v1/finance/profile?currency=BRL"+extraQuery,
    {method:"GET",headers:{
      Authorization:"Bearer "+token,
      Origin:"https://southstabr.github.io"
    }}
  );
}

test("two simultaneous accounts read only their own D1 profile rows",async()=>{
  const {env,queries}=mockEnv();
  const [responseA,responseB]=await Promise.all([
    route(profileRequest(USER_A),env),
    route(profileRequest(USER_B),env)
  ]);
  assert.equal(responseA.status,200);
  assert.equal(responseB.status,200);
  const owners=queries
    .filter(item=>item.sql.includes("FROM finance_profiles WHERE user_id=?1 AND currency=?2"))
    .map(item=>item.params[0])
    .sort();
  assert.deepEqual(owners,[USER_A,USER_B].sort());
  assert.equal(queries.length,2);
});

test("a browser-supplied userId query parameter cannot select another account's data",async()=>{
  const {env,queries}=mockEnv();
  const response=await route(
    profileRequest(USER_A,"&userId="+encodeURIComponent(USER_ATTACKER)),
    env
  );
  assert.equal(response.status,200);
  assert.deepEqual(queries.map(item=>item.params[0]),[USER_A]);
  assert.equal(queries.some(item=>item.params.includes(USER_ATTACKER)),false);
});

test("an invalid or missing signed token fails closed before any D1 query",async()=>{
  const {env,queries}=mockEnv();
  const request=new Request(
    "https://finance-api.southstabr-api.workers.dev/v1/finance/profile?currency=BRL",
    {headers:{Origin:"https://southstabr.github.io",Authorization:"Bearer "+"invalid."+"A".repeat(40)+".invalid"}}
  );
  const response=await route(request,env);
  assert.equal(response.status,401);
  assert.equal(queries.length,0);
});
