import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const hubAccess = await readFile(new URL("../src/hub-access.js", import.meta.url), "utf8");
const sync = await readFile(new URL("../src/cloud/finance-d1-sync.js", import.meta.url), "utf8");
const bootstrap = await readFile(new URL("../src/finance/bootstrap.js", import.meta.url), "utf8");
const page = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("Finance uses the shared platform outage screen for central authentication failures", () => {
  assert.match(hubAccess, /availability\?\.status==="unavailable"/);
  assert.match(hubAccess, /SouthstabrAvailabilityGate\?\.show/);
  assert.match(hubAccess, /if\(decision\.availabilityUnavailable\)return/);
});

test("Finance locks its workspace when the D1 ingress reports capacity or provider unavailability", () => {
  assert.match(sync, /response\.status===503\|\|data\.availability\?\.status==="unavailable"/);
  assert.match(sync, /SouthstabrAvailabilityGate\?\.show/);
});

test("Finance does not open D1 until central membership is confirmed and resumes after recovery", () => {
  assert.match(bootstrap, /while \(membership === false && window\.SouthstabrAvailabilityGate\?\.isActive\?\.\(\)\)/);
  assert.match(bootstrap, /southstabr:availability-restored/);
  assert.match(bootstrap, /if \(membership !== true && membership\?\.authorized !== true\) return false;/);
});

test("Finance restarts an incomplete startup only after the shared gate reports recovery", () => {
  assert.match(bootstrap, /await waitForAvailabilityRecovery\(\);\s*membership = await requireHubMembership\(\);/);
  assert.match(page, /southstabr:availability-restored[\s\S]*?window\.location\.reload\(\)/);
});
