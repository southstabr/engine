import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { resolveFinanceE2EFile } from "../scripts/serve-e2e.mjs";

test("Finance E2E serves application files from Finance and shared assets from the public-site root", async () => {
  const base = await mkdtemp(join(tmpdir(), "southstabr-finance-e2e-"));
  const financeRoot = join(base, "Finance");
  const sharedSiteRoot = join(base, "shared-site");
  try {
    await mkdir(join(financeRoot, "src"), { recursive: true });
    await mkdir(join(sharedSiteRoot, "assets", "brand"), { recursive: true });
    await writeFile(join(financeRoot, "index.html"), "<main>Finance</main>");
    await writeFile(join(financeRoot, "src", "app.js"), "export {};");
    await writeFile(join(sharedSiteRoot, "assets", "brand", "star.svg"), "<svg/>");

    assert.equal(resolveFinanceE2EFile("/", { financeRoot, sharedSiteRoot }), resolve(financeRoot, "index.html"));
    assert.equal(resolveFinanceE2EFile("/src/app.js", { financeRoot, sharedSiteRoot }), resolve(financeRoot, "src/app.js"));
    assert.equal(
      resolveFinanceE2EFile("/assets/brand/star.svg", { financeRoot, sharedSiteRoot }),
      resolve(sharedSiteRoot, "assets/brand/star.svg")
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("Finance E2E fails closed when shared site assets have not been checked out", () => {
  assert.equal(resolveFinanceE2EFile("/assets/brand/star.svg", {
    financeRoot: process.cwd(),
    sharedSiteRoot: ""
  }), null);
});

test("Finance E2E static file resolver rejects paths outside either permitted root", () => {
  const financeRoot = resolve("Finance");
  const sharedSiteRoot = resolve("shared-site");
  const financePath = resolveFinanceE2EFile("/../../etc/passwd", { financeRoot, sharedSiteRoot });
  const sharedPath = resolveFinanceE2EFile("/assets/../../etc/passwd", { financeRoot, sharedSiteRoot });
  assert.ok(financePath?.startsWith(financeRoot + process.platform === "win32" ? "\\\\" : "/"));
  assert.ok(sharedPath?.startsWith(financeRoot + process.platform === "win32" ? "\\\\" : "/"));
  assert.notEqual(financePath, "/etc/passwd");
  assert.notEqual(sharedPath, "/etc/passwd");
});
