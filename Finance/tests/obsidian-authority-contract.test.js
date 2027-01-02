import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Finance obtains its identity and entitlement decision from Obsidian Core", async () => {
  const source = await read("../src/hub-access.js");
  assert.match(source, /window\.SouthstabrCoreAPI\?\.request/);
  assert.match(source, /request\(["']\/finance\/token["']/);
  assert.doesNotMatch(source, /password|scrypt|DATABASE_URL|(?:postgres(?:ql)?|mysql|mariadb|mongodb):\/\/|@[^\/\s]*(?:database|postgres|mysql|mongo)/i);
});

test("Finance data requests use only the dedicated Finance ingress", async () => {
  const source = await read("../src/cloud/finance-d1-sync.js");
  assert.match(source, /FINANCE_API_URL\s*=\s*["']https:\/\/southstabr-finance-ingress\.southstabr-api\.workers\.dev["']/);
  assert.match(source, /Authorization/);
  assert.match(source, /getHubToken/);
  assert.doesNotMatch(source, /DATABASE_URL|(?:postgres(?:ql)?|mysql|mariadb|mongodb):\/\/|@[^\/\s]*(?:database|postgres|mysql|mongo)/i);
});
