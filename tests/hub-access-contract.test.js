import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const source=await readFile(new URL("../src/hub-access.js",import.meta.url),"utf8");
const worker=await readFile(new URL("../cloudflare/finance-worker/index.js",import.meta.url),"utf8");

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
test("Finance local and remote verification both bind signed tokens to the Finance key",()=>{
 assert.match(worker,/claims\.area_access_key!==undefined&&claims\.area_access_key!=="southstabr\.area\.finance\.access"/);
 assert.match(worker,/identity\.accessKey!=="southstabr\.area\.finance\.access"/);
 assert.match(worker,/accessKey:claims\.area_access_key/);
});
