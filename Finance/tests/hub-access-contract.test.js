import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const source=await readFile(new URL("../src/hub-access.js",import.meta.url),"utf8");
const client=await readFile(new URL("../src/cloud/finance-d1-sync.js",import.meta.url),"utf8");

test("Finance requests its canonical stable area access key before acquiring a token",()=>{
 assert.match(source,/const FINANCE_ACCESS_KEY="southstabr\.area\.finance\.access"/);
 assert.match(source,/JSON\.stringify\(\{accessKey:FINANCE_ACCESS_KEY\}\)/);
 assert.match(source,/data\.accessKey!==FINANCE_ACCESS_KEY/);
});
test("Family restrictions and temporary outages are not misreported as a payment renewal",()=>{
 assert.match(source,/reason==="family_area_disabled"/);
 assert.match(source,/reason==="family_product_access_disabled"/);
 assert.match(source,/reason==="area_temporarily_unavailable"/);
 assert.match(source,/reason==="area_registry_unavailable"/);
 assert.match(source,/FAMILY AREA ACCESS DISABLED/);
 assert.match(source,/AREA TEMPORARILY UNAVAILABLE/);
 assert.match(source,/if\(!loginRequired&&!paymentRequired\)return/);
});
test("Finance data requests use the Obsidian ingress and never address the retired direct-D1 Worker",()=>{
 assert.match(client,/const FINANCE_API_URL = "https:\/\/southstabr-finance-ingress\.southstabr-api\.workers\.dev"/);
 assert.doesNotMatch(client,/finance-api\.southstabr-api\.workers\.dev/);
 assert.doesNotMatch(client,/FINANCE_DATA_ENCRYPTION_KEY|AUTH_TOKEN_SECRET|FINANCE_DB/);
});

test("account-sharing enforcement is rendered as a restriction and never as a membership renewal",()=>{
 assert.match(source,/error\.status===423\|\|error\.status===403/);
 assert.match(source,/error\.data\?\.error==="account_restricted"/);
 assert.match(source,/reason==="account_restricted"/);
 assert.match(source,/"ACCOUNT ACCESS RESTRICTED"/);
 assert.match(source,/temporarily restricted from product areas/);
});


test("a principal-account penalty is enforced by the central access gate for dependent Finance sessions",()=>{
 assert.match(source,/reason==="account_restricted"/);
 assert.match(source,/decision\.message\|\|"This account is temporarily restricted from product areas/);
 assert.match(source,/The Dashboard, account security and contest remain available/);
 assert.match(source,/if\(!loginRequired&&!paymentRequired\)return/);
});
