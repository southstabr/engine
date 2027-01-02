import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createFinanceE2EServer, resolveFinanceE2EFile } from "../scripts/serve-e2e.mjs";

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
  // WHATWG URL normalizes dot segments before the resolver sees the path.
  // The canonicalized path must still remain under the Finance root.
  const financePath = resolveFinanceE2EFile("/../../../../../../etc/passwd", { financeRoot, sharedSiteRoot });
  const sharedPath = resolveFinanceE2EFile("/assets/../../../../../../etc/passwd", { financeRoot, sharedSiteRoot });
  assert.ok(financePath?.startsWith(financeRoot + sep));
  assert.ok(sharedPath?.startsWith(financeRoot + sep));
  assert.notEqual(financePath, "/etc/passwd");
  assert.notEqual(sharedPath, "/etc/passwd");
});

test("Finance E2E serves the actual shared availability CSS and brand star over HTTP", async () => {
  const base = await mkdtemp(join(tmpdir(), "southstabr-finance-e2e-http-"));
  const financeRoot = join(base, "Finance");
  const sharedSiteRoot = join(base, "shared-site");
  const css = "/* shared availability gate */ .gate { display: block; }";
  const star = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/></svg>';
  const server = createFinanceE2EServer({ financeRoot, sharedSiteRoot });
  try {
    await mkdir(join(financeRoot, "src"), { recursive: true });
    await mkdir(join(sharedSiteRoot, "assets", "css"), { recursive: true });
    await mkdir(join(sharedSiteRoot, "assets", "brand"), { recursive: true });
    await writeFile(join(financeRoot, "index.html"), "<main>Finance E2E</main>");
    await writeFile(join(financeRoot, "src", "app.js"), "export {};");
    await writeFile(join(sharedSiteRoot, "assets", "css", "availability-gate.css"), css);
    await writeFile(join(sharedSiteRoot, "assets", "brand", "star.svg"), star);

    await new Promise((resolveListen, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolveListen);
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const origin = "http://127.0.0.1:" + address.port;

    const cssResponse = await fetch(origin + "/assets/css/availability-gate.css");
    assert.equal(cssResponse.status, 200);
    assert.match(cssResponse.headers.get("content-type") || "", /^text\/css\b/);
    assert.equal(await cssResponse.text(), css);

    const starResponse = await fetch(origin + "/assets/brand/star.svg");
    assert.equal(starResponse.status, 200);
    assert.match(starResponse.headers.get("content-type") || "", /^image\/svg\+xml\b/);
    assert.equal(await starResponse.text(), star);

    const appResponse = await fetch(origin + "/src/app.js");
    assert.equal(appResponse.status, 200);
    assert.equal(await appResponse.text(), "export {};");
  } finally {
    if (server.listening) {
      await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("Finance E2E does not follow a symlink outside a permitted static root", async () => {
  const base = await mkdtemp(join(tmpdir(), "southstabr-finance-e2e-symlink-"));
  const financeRoot = join(base, "Finance");
  const sharedSiteRoot = join(base, "shared-site");
  const outsideRoot = join(base, "outside");
  const server = createFinanceE2EServer({ financeRoot, sharedSiteRoot });
  try {
    await mkdir(financeRoot, { recursive: true });
    await mkdir(sharedSiteRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });
    await writeFile(join(outsideRoot, "secret.txt"), "must not be served");
    await symlink(join(outsideRoot, "secret.txt"), join(financeRoot, "leak.txt"));

    await new Promise((resolveListen, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolveListen);
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const response = await fetch("http://127.0.0.1:" + address.port + "/leak.txt");
    assert.equal(response.status, 500);
    assert.equal(await response.text(), "Static test server error");
  } finally {
    if (server.listening) {
      await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
    }
    await rm(base, { recursive: true, force: true });
  }
});
