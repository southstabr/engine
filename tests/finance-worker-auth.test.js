import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {authenticate,verifySignedFinanceToken} from "../cloudflare/finance-worker/index.js";

const SECRET="test-only-finance-signing-secret-with-more-than-32-bytes";
const USER_ID="3b241101-e2bb-4255-8caf-4136c566a962";
const SESSION_ID="8a5f1c42-8c77-4e7d-8c4d-7a5b7c2e3f10";
function sign(claims,secret=SECRET){
  const header=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
  const payload=Buffer.from(JSON.stringify(claims)).toString("base64url");
  const input=header+"."+payload;
  return input+"."+createHmac("sha256",secret).update(input).digest("base64url");
}
function claims(overrides={}){
  const now=Math.floor(Date.now()/1000);
  return {iss:"southstabr-hub",aud:"southstabr-finance",sub:USER_ID,sid:SESSION_ID,scope:"finance:readwrite",area_access_key:"southstabr.area.finance.access",iat:now,exp:now+120,jti:randomUUID(),...overrides};
}
function request(token){
  return new Request("https://finance-api.southstabr-api.workers.dev/v1/finance/profile?currency=BRL",{
    headers:{Authorization:"Bearer "+token,Origin:"https://southstabr.github.io"}
  });
}

test("valid HUB-signed Finance JWTs are verified locally before Core rechecks current session and entitlement",async()=>{
  const originalFetch=globalThis.fetch;
  let networkCalls=0;
  globalThis.fetch=async(url,options)=>{
    networkCalls+=1;
    assert.match(String(url),/\/finance\/token\/verify$/);
    assert.equal(options.method,"POST");
    return new Response(JSON.stringify({
      authenticated:true,userId:USER_ID,sessionId:SESSION_ID,
      scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()
    }),{status:200,headers:{"Content-Type":"application/json"}});
  };
  try{
    const token=sign(claims());
    const identity=await authenticate(request(token),{AUTH_TOKEN_SECRET:SECRET});
    assert.equal(identity.userId,USER_ID);
    assert.equal(identity.sessionId,SESSION_ID);
    assert.equal(identity.accessKey,"southstabr.area.finance.access");
    assert.ok(Date.parse(identity.expiresAt)>Date.now());
    assert.equal(networkCalls,1);
  }finally{globalThis.fetch=originalFetch;}
});

test("tampered, expired, wrong-audience, wrong-scope and overlong tokens are rejected",async()=>{
  const now=Math.floor(Date.now()/1000);
  const invalid=[
    sign(claims({exp:now-1})),
    sign(claims({aud:"other-service"})),
    sign(claims({area_access_key:"southstabr.area.personal_dictionary.access"})),
    sign(claims({scope:"finance:read"})),
    sign(claims({exp:now+121})),
    sign(claims({sub:"not-a-user-id"}))
  ];
  const valid=sign(claims());
  const parts=valid.split(".");
  parts[2]=(parts[2][0]==="A"?"B":"A")+parts[2].slice(1);
  invalid.push(parts.join("."));
  for(const token of invalid)assert.equal(await verifySignedFinanceToken(token,{AUTH_TOKEN_SECRET:SECRET}),null);
});

test("a missing shared signing secret fails closed as a service configuration error",async()=>{
  await assert.rejects(
    ()=>verifySignedFinanceToken(sign(claims()),{}),
    error=>error.status===503
  );
});

test("opaque legacy tokens alone use the temporary HUB verification route",async()=>{
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async(_url,options)=>{
    calls+=1;
    assert.equal(options.method,"POST");
    return new Response(JSON.stringify({authenticated:true,userId:USER_ID,sessionId:SESSION_ID,scope:"finance:readwrite",accessKey:"southstabr.area.finance.access",expiresAt:new Date(Date.now()+60000).toISOString()}),{status:200});
  };
  try{
    const identity=await authenticate(request("A".repeat(64)),{AUTH_TOKEN_SECRET:SECRET});
    assert.equal(identity.userId,USER_ID);
    assert.equal(identity.sessionId,SESSION_ID);
    assert.equal(identity.accessKey,"southstabr.area.finance.access");
    assert.equal(calls,1);
  }finally{globalThis.fetch=originalFetch;}
});
