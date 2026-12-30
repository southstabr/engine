import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const sourceRoot = path.resolve("src");

async function collectJavaScript(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJavaScript(file));
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(file);
  }
  return files.sort();
}

function localImports(source) {
  const imports = [];
  const pattern = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    if (match[1].startsWith(".")) imports.push(match[1]);
  }
  return imports;
}

test("source modules resolve every relative import without URL cache-busting identities", async () => {
  const files = await collectJavaScript(sourceRoot);
  assert.ok(files.length > 0);
  const known = new Set(files.map(file => path.resolve(file)));
  for (const file of files) {
    const source = await readFile(file, "utf8");
    const imports = localImports(source);
    assert.equal(new Set(imports).size, imports.length, file + " has duplicate local import specifiers");
    for (const specifier of imports) {
      assert.equal(/[?#]/.test(specifier), false, file + " uses a query/hash in a local module import: " + specifier);
      const target = path.resolve(path.dirname(file), specifier);
      assert.equal(known.has(target), true, file + " references a missing local module: " + specifier);
    }
  }
});

test("domain modules do not depend on presentation or infrastructure modules", async () => {
  const files = await collectJavaScript(path.join(sourceRoot, "domain"));
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const specifier of localImports(source)) {
      const target = path.resolve(path.dirname(file), specifier);
      assert.equal(target.startsWith(path.join(sourceRoot, "app") + path.sep), false,
        file + " imports presentation code: " + specifier);
      assert.equal(target.startsWith(path.join(sourceRoot, "infrastructure") + path.sep), false,
        file + " imports infrastructure code: " + specifier);
    }
  }
});

test("domain root does not contain compatibility re-export facades", async () => {
  const files = await collectJavaScript(path.join(sourceRoot, "domain"));
  const root = path.join(sourceRoot, "domain");
  for (const file of files.filter(file => path.dirname(file) === root)) {
    const source = await readFile(file, "utf8");
    assert.equal(source.trimStart().startsWith("export * from "), false,
      file + " must not be a compatibility facade; import its canonical domain module directly");
  }
});

test("source import graph contains no circular module dependencies", async () => {
  const files = await collectJavaScript(sourceRoot);
  const known = new Set(files.map(file => path.resolve(file)));
  const graph = new Map();
  for (const file of files) {
    const source = await readFile(file, "utf8");
    graph.set(path.resolve(file), localImports(source)
      .map(specifier => path.resolve(path.dirname(file), specifier))
      .filter(target => known.has(target)));
  }
  const active = new Set();
  const complete = new Set();
  function visit(file, trail) {
    if (active.has(file)) {
      const start = trail.indexOf(file);
      throw new Error("Circular dependency: " + [...trail.slice(start), file].map(item => path.relative(sourceRoot, item)).join(" -> "));
    }
    if (complete.has(file)) return;
    active.add(file);
    for (const target of graph.get(file) ?? []) visit(target, [...trail, file]);
    active.delete(file);
    complete.add(file);
  }
  for (const file of graph.keys()) visit(file, []);
});

test("Finance locks its in-memory workspace immediately when the HUB session changes in another tab", async () => {
  const source = await readFile(path.join(sourceRoot, "cloud/finance-d1-sync.js"), "utf8");
  assert.match(source, /southstar\.auth-event\.v1/);
  assert.match(source, /new BroadcastChannel\("southstar-auth"\)/);
  assert.match(source, /lockFinanceForAccountChange\(/);
  assert.match(source, /window\.addEventListener\("storage"/);
});

test("Finance uses 120-second signed-token renewal instead of repeated HUB identity polling", async () => {
  const source = await readFile(path.join(sourceRoot, "cloud/finance-d1-sync.js"), "utf8");
  assert.match(source, /function scheduleTokenRefresh\(\)/);
  assert.match(source, /const renewalLeadMs=15000\+Math\.floor\(Math\.random\(\)\*15000\)/);
  assert.match(source, /activeTokenExpiresAt-Date\.now\(\)-renewalLeadMs/);
  assert.match(source, /await getHubToken\(true\)/);
  assert.match(source, /activeTokenExpiresAt=Date\.parse\(data\.expiresAt\)\|\|Date\.now\(\)\+120000/);
  assert.doesNotMatch(source, /fetch\(HUB_API_URL\+"\/auth\/me"/);
  assert.doesNotMatch(source, /setInterval\(check,30000\)/);
  assert.match(source, /error\.status===401\|\|error\.status===403/);
});

test("Finance obtains one bounded HUB token for the initial access and D1 session", async () => {
  const gate = await readFile(path.join(sourceRoot, "hub-access.js"), "utf8");
  const page = await readFile(path.join(sourceRoot, "../index.html"), "utf8");
  const sync = await readFile(path.join(sourceRoot, "cloud/finance-d1-sync.js"), "utf8");
  assert.match(gate, /window\.SouthstarHubAPI\?\.request/);
  assert.match(gate, /request\("\/finance\/token"/);
  assert.doesNotMatch(gate, /fetch\(/);
  assert.doesNotMatch(sync, /HUB_API_URL/);
  assert.doesNotMatch(gate, /\/access\/check/);
  assert.match(gate, /const delays=\[0,500,1500\]/);
  assert.doesNotMatch(gate, /for\(;;\)/);
  assert.match(gate, /return decision/);
  assert.match(page, /initializeFinanceD1Sync\(membership===true\?null:membership\)/);
  assert.match(sync, /export async function initializeFinanceD1Sync\(bootstrapToken=null\)/);
  assert.match(sync, /activeToken=bootstrapToken\.token/);
  assert.match(sync, /await getHubToken\(true\)/);
});

test("local Finance development explicitly passes the HUB membership gate", async () => {
  const source = await readFile(path.join(sourceRoot, "hub-access.js"), "utf8");
  assert.match(source, /if\(location\.hostname==="localhost"\|\|location\.hostname==="127\.0\.0\.1"\)return true/);
});

test("Finance Worker validates signed JWTs locally before Core rechecks the active session and account restriction", async () => {
  const source = await readFile(path.join(sourceRoot, "../cloudflare/finance-worker/index.js"), "utf8");
  assert.match(source, /async function verifySignedFinanceToken\(token,env\)/);
  assert.match(source, /crypto\.subtle\.verify\("HMAC"/);
  assert.match(source, /claims\.iss!=="southstabr-hub"/);
  assert.match(source, /claims\.aud!=="southstabr-finance"/);
  assert.match(source, /claims\.scope!=="finance:readwrite"/);
  assert.match(source, /claims\.exp-claims\.iat>120/);
  assert.match(source, /tokenVerification=typeof env\.AUTH_TOKEN_SECRET/);
  assert.match(source, /tokenVerification!=="ready"/);
  assert.match(source, /let localIdentity=null;\s*if\(token\.includes\("\."\)\)\{\s*localIdentity=await verifySignedFinanceToken\(token,env\);\s*if\(!localIdentity\|\|localIdentity\.accessKey!=="southstabr\.area\.finance\.access"\)return null;\s*\}/);
  assert.match(source, /await fetch\(HUB_VERIFY_URL/);
  assert.match(source, /typeof identity\.sessionId!==\"string\"/);
  assert.match(source, /identity\?\.error===\"account_restricted\"/);
});
