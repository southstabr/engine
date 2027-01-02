import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // The shared runtime probes the production Core health endpoint on startup.
  // Keep Finance UI tests deterministic and isolated from production availability.
  await page.route("https://southstabr-core-ingress.southstabr-api.workers.dev/health", route =>
    route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ ok: true, coreReady: true }) })
  );
  await page.route("**/admin/auth/me**", route => {
    const requestHeaders = route.request().headers();
    const origin = requestHeaders.origin || "http://127.0.0.1:4173";
    const corsHeaders = {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
      "access-control-allow-headers": requestHeaders["access-control-request-headers"] || "content-type, x-device-id, authorization",
      "vary": "Origin"
    };
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    return route.fulfill({
      status: 401,
      contentType: "application/json; charset=utf-8",
      headers: corsHeaders,
      body: JSON.stringify({ ok: false, error: "unauthorized" })
    });
  });
});

async function waitForPreloaderState(page, expression, label) {
  const diagnostics = [];
  page.on("requestfailed", request => diagnostics.push("REQUEST " + request.url() + " " + (request.failure()?.errorText || "failed")));
  page.on("pageerror", error => diagnostics.push("PAGEERROR " + error.message));
  page.on("console", message => { if (message.type() === "error") diagnostics.push("CONSOLE " + message.text()); });
  try {
    await page.waitForFunction(expression, null, { timeout: 8000 });
  } catch (error) {
    const state = await page.evaluate(() => ({
      releaseFunction: typeof window.__southstabrReleasePreloader,
      booting: document.documentElement.dataset.southstabrBooting || null,
      resolving: document.documentElement.dataset.southstabrResolving || null,
      fading: document.documentElement.dataset.southstabrFading || null,
      revealing: document.documentElement.dataset.southstabrRevealing || null,
      gate: document.querySelector("#southstabr-availability-gate") ? {
        hidden: document.querySelector("#southstabr-availability-gate").hidden,
        pending: document.querySelector("#southstabr-availability-gate").dataset.pendingReveal || null
      } : null,
      scripts: [...document.scripts].map(script => script.src).filter(Boolean),
      sharedResources: performance.getEntriesByType("resource").map(entry => entry.name).filter(name => name.includes("southstabr.github.io/assets/"))
    }));
    throw new Error(label + " did not complete: " + JSON.stringify({ state, diagnostics, cause: error.message }));
  }
}

async function assertAvailabilityGateHidden(page) {
  const gate = page.locator("#southstabr-availability-gate");
  await expect(gate).toHaveCount(1);
  await expect(gate).toBeHidden();
  const state = await gate.evaluate(element => ({
    hidden: element.hidden,
    display: getComputedStyle(element).display,
    pointerEvents: getComputedStyle(element).pointerEvents
  }));
  expect(state).toEqual({ hidden: true, display: "none", pointerEvents: "none" });
}

test("startup interface waits 1.5 seconds after the star has fully exited", async ({ page }) => {
  await page.addInitScript(() => {
    window.__southstabrStarExitAt = null;
    window.__southstabrRevealAt = null;
    document.addEventListener("animationend", event => {
      if (event.target === document.documentElement &&
          event.animationName === "southstabr-star-dismiss") {
        window.__southstabrStarExitAt = performance.now();
      }
    }, true);
    const observer = new MutationObserver(() => {
      if (document.documentElement.dataset.southstabrRevealing === "true" &&
          window.__southstabrRevealAt === null) {
        window.__southstabrRevealAt = performance.now();
      }
    });
    observer.observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-southstabr-booting", "data-southstabr-revealing"]
    });
  });

  await page.goto("/");
  await waitForPreloaderState(page, () => window.__southstabrRevealAt !== null, "Preloader reveal");
  const timing = await page.evaluate(() => ({
    starExitAt: window.__southstabrStarExitAt,
    revealAt: window.__southstabrRevealAt,
    elapsed: window.__southstabrRevealAt - window.__southstabrStarExitAt
  }));
  expect(timing.starExitAt, JSON.stringify(timing)).not.toBeNull();
  expect(timing.elapsed, JSON.stringify(timing)).toBeGreaterThanOrEqual(1500);
});

test("an availability warning respects the 1.5-second post-star cooldown", async ({ page }) => {
  const healthUrl = "https://southstabr-core-ingress.southstabr-api.workers.dev/health";
  await page.unroute(healthUrl);
  await page.route(healthUrl, route => route.fulfill({
    status: 503,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify({ ok: false, coreReady: false, error: "test_unavailable" })
  }));

  await page.addInitScript(() => {
    window.__southstabrStarExitAt = null;
    window.__southstabrGatePendingAt = null;
    window.__southstabrGateShownAt = null;
    document.addEventListener("animationend", event => {
      if (event.target === document.documentElement &&
          event.animationName === "southstabr-star-dismiss") {
        window.__southstabrStarExitAt = performance.now();
      }
    }, true);
    const observer = new MutationObserver(() => {
      const gate = document.querySelector("#southstabr-availability-gate");
      if (gate?.dataset.pendingReveal === "true" && window.__southstabrGatePendingAt === null) {
        window.__southstabrGatePendingAt = performance.now();
      }
      if (gate && !gate.hidden && window.__southstabrGateShownAt === null) {
        window.__southstabrGateShownAt = performance.now();
      }
    });
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["hidden", "data-pending-reveal"]
    });
  });

  await page.goto("/");
  await waitForPreloaderState(page, () => window.__southstabrGateShownAt !== null, "Availability gate reveal");
  const timing = await page.evaluate(() => ({
    starExitAt: window.__southstabrStarExitAt,
    gatePendingAt: window.__southstabrGatePendingAt,
    gateShownAt: window.__southstabrGateShownAt,
    elapsedAfterStar: window.__southstabrGateShownAt - window.__southstabrStarExitAt,
    confirmationElapsed: window.__southstabrGateShownAt - window.__southstabrGatePendingAt
  }));
  expect(timing.starExitAt, JSON.stringify(timing)).not.toBeNull();
  expect(timing.gatePendingAt, JSON.stringify(timing)).not.toBeNull();
  expect(timing.elapsedAfterStar, JSON.stringify(timing)).toBeGreaterThanOrEqual(1500);
  // The cooldown is anchored to the star exit, not the earlier/later gate-pending signal.
  expect(timing.confirmationElapsed, JSON.stringify(timing)).toBeGreaterThanOrEqual(0);
  await expect(page.locator("#southstabr-availability-gate")).toBeVisible();
});

test("a single successful recovery response cannot remove the availability gate", async ({ page }) => {
  const healthUrl = "https://southstabr-core-ingress.southstabr-api.workers.dev/health";
  await page.unroute(healthUrl);
  let healthy = false;
  await page.route(healthUrl, route => route.fulfill({
    status: healthy ? 200 : 503,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify(healthy
      ? { ok: true, coreReady: true }
      : { ok: false, coreReady: false, error: "test_unavailable" })
  }));

  await page.goto("/");
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.show({ code: "test_unavailable" }));
  const gate = page.locator("#southstabr-availability-gate");
  await expect(gate).toBeVisible({ timeout: 12000 });

  healthy = true;
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.clear());
  await page.waitForTimeout(3000);
  await expect(gate).toBeVisible();
  await expect(gate).toBeHidden({ timeout: 12000 });
});

test("Finance opens as a manual personal-finance workspace with twenty-four areas", async ({ page }) => {
  const startupDiagnostics=[];
  page.on("pageerror",error=>startupDiagnostics.push("PAGEERROR "+error.message));
  page.on("console",message=>{if(message.type()==="error")startupDiagnostics.push("CONSOLE "+message.text());});
  page.on("requestfailed",request=>startupDiagnostics.push("REQUEST "+request.url().split("?")[0]+" "+(request.failure()?.errorText||"failed")));
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await expect(page).toHaveTitle(/Finance/);
  try {
    await expect(page.getByRole("heading", { name: /Your financial position\./ })).toBeVisible();
  } catch(error) {
    const pageState=await page.evaluate(()=>({
      title:document.title,
      appText:document.querySelector("#app")?.innerText?.slice(0,1800)||"",
      bodyText:document.body?.innerText?.slice(0,2400)||"",
      languageReady:typeof window.SouthstarLanguage,
      appScripts:[...document.scripts].map(script=>script.src).filter(Boolean)
    }));
    console.log("FINANCE_STARTUP_DIAGNOSTICS",JSON.stringify({startupDiagnostics,pageState}));
    throw error;
  }
  await expect(page.locator(".main-balance")).toHaveCount(0);
  await expect(page.locator(".balance-panel > strong")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.locator(".primary-nav button")).toHaveCount(4);
  await expect(page.locator(".workspace-link")).toHaveCount(24);
  await expect(page.getByText("MANUAL WORKSPACE", { exact: false }).first()).toBeVisible();
  await expect(page.locator("button.quick-action.positive")).toBeVisible();
  await expect(page.locator("button.quick-action.negative")).toBeVisible();
});

test("a client service supports multiple amounts and only becomes income when received", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="clients"]').click();
  await page.getByRole("button", { name: /Add clients/ }).click();

  await page.getByLabel("Client name").fill("Northstar Client");
  await page.getByLabel("Usual amount").fill("25,00");
  await page.getByRole("button", { name: "Save record" }).click();

  await expect(page.getByText("Northstar Client").first()).toBeVisible();
  const serviceForm = page.locator("[data-service-form]");
  await expect(serviceForm.locator('[name="partAmount"]')).toHaveValue("25,00");
  await serviceForm.locator('[name="partAmount"]').fill("12,50");
  await serviceForm.getByRole("button", { name: /Add amount/ }).click();
  const parts = serviceForm.locator('[name="partAmount"]');
  await parts.nth(1).fill("7,50");
  await expect(serviceForm.locator("[data-service-total]")).toHaveText("R$ 20,00");
  await serviceForm.locator('[name="details"]').fill("On-site service");
  await serviceForm.getByRole("button", { name: "Save scheduled service" }).click();

  const visit = page.locator(".visit-row").filter({ hasText: "Northstar Client" });
  await expect(visit).toContainText("scheduled");
  await expect(visit).toContainText("R$ 20,00");
  await visit.getByRole("button", { name: "Mark received" }).click();
  await expect(visit).toContainText("paid");

  await page.getByRole("button", { name: "Overview" }).first().click();
  await expect(page.locator(".balance-panel > strong")).toHaveText("R$ 20,00");
});

test("expected income remains a forecast until a receipt is recorded", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="income-sources"]').click();
  await page.getByRole("button", { name: /Add income sources/ }).click();
  await page.getByLabel("Income source", { exact: true }).fill("Expected freelance work");
  await page.getByLabel("Expected amount").fill("450,00");
  await page.getByLabel("Frequency").selectOption("monthly");
  await page.getByLabel("Next expected date").fill("2027-01-15");
  await page.getByRole("button", { name: "Save record" }).click();
  await page.getByRole("button", { name: "Overview" }).first().click();
  await expect(page.locator(".balance-panel > strong")).toHaveText("R$ 0,00");
  await expect(page.getByText("R$ 450,00").first()).toBeVisible();
});

test("the service calculator adds multiple line items and saves a quote", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="work-calculator"]').click();
  const form = page.locator("[data-quote-form]");
  await form.locator('[name="name"]').fill("Monthly website support");
  await form.locator('[name="unitPrice"]').fill("100,00");
  await form.locator('[name="quantity"]').fill("2");
  await page.getByRole("button", { name: /Add another item/ }).click();
  const lines = form.locator(".quote-line");
  await expect(lines).toHaveCount(2);
  await lines.nth(1).locator('[name="unitPrice"]').fill("50,00");
  await lines.nth(1).locator('[name="quantity"]').fill("1");
  await form.locator('[name="costs"]').fill("20,00");
  await form.locator('[name="margin"]').fill("10");
  await expect(form.locator("[data-quote-total]")).toHaveText("R$ 297,00");
  await form.getByRole("button", { name: "Save quote" }).click();
  await expect(page.locator(".quote-saved-row")).toContainText("Monthly website support");
});

test("a second currency profile has its own ledger and can be switched", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  const form = page.locator("[data-create-profile-form]");
  await form.locator('[name="currency"]').selectOption("CAD");
  await form.locator('[name="name"]').fill("Canada household");
  await form.getByRole("button", { name: /Create profile/ }).click();
  await expect(page.locator(".profile-chip")).toContainText("CAD");
  await expect(page.getByRole("heading", { name: /Your financial position\./ })).toBeVisible();
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await expect(page.locator(".profile-card")).toHaveCount(2);
  await page.getByRole("button", { name: /Switch to profile/ }).click();
  await expect(page.locator(".profile-chip")).toContainText("BRL");
});

test("household roster supports seven named people including the owner", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="household"]').click();
  const form = page.locator("[data-member-form]");
  await form.locator('[name="name"]').fill("Alex");
  await form.getByRole("button", { name: /Add member/ }).click();
  await expect(page.locator(".household-member-card")).toHaveCount(2);
  await expect(page.locator(".module-heading")).toContainText("2 / 7 MEMBERS");
});

test("grocery prices feed shopping totals and a single confirmed expense", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="groceries"]').click();

  const productForm = page.locator("[data-grocery-product-form]");
  await productForm.locator('[name="name"]').fill("Jasmine rice");
  await productForm.locator('[name="brandLabel"]').fill("House label");
  await productForm.locator('[name="packageQuantity"]').fill("5");
  await productForm.locator('[name="packageUnit"]').selectOption("kg");
  await productForm.locator('[name="price"]').fill("25,00");
  await productForm.locator('[name="store"]').fill("North Market");
  await productForm.locator('[name="expectedMonthlyPacks"]').fill("2");
  await productForm.locator('[name="essential"]').check();
  await productForm.getByRole("button", { name: "Save product" }).click();
  await expect(page.locator(".product-price-row")).toContainText("Jasmine rice");

  const listForm = page.locator("[data-grocery-list-form]");
  await listForm.locator('[name="name"]').fill("Weekly groceries");
  await listForm.locator('[name="store"]').fill("North Market");
  await listForm.getByRole("button", { name: /Create list/ }).click();

  const itemForm = page.locator("[data-grocery-item-form]");
  await itemForm.locator('[name="productId"]').selectOption({ label: "Jasmine rice · House label" });
  await itemForm.locator('[name="quantity"]').fill("2");
  await itemForm.locator('[name="unitPrice"]').fill("25,00");
  await itemForm.getByRole("button", { name: /Add item/ }).click();

  const card = page.locator(".shopping-list-card").filter({ hasText: "Weekly groceries" });
  await expect(card).toContainText("R$ 50,00");
  await card.getByRole("button", { name: "Bought" }).click();
  await card.getByRole("button", { name: /Complete purchase/ }).click();
  await expect(page.locator(".completed-shopping-list")).toContainText("Weekly groceries");

  await page.getByRole("button", { name: "Overview" }).first().click();
  await expect(page.locator(".balance-panel > strong")).toHaveText("-R$ 50,00");
});

test("currency intelligence distinguishes conversion rates from national price levels", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  await page.locator('.workspace-link[data-module="currency-intelligence"]').click();
  await expect(page.getByRole("heading", { name: /Currency and purchasing-power intelligence/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /World Bank indicator/ })).toBeVisible();
  await expect(page.getByText(/Exchange rates measure currency conversion/i)).toBeVisible();
});

test("all application consumers share one Core API and availability controller instance", async ({ page }) => {
  await page.goto("/");
  await assertAvailabilityGateHidden(page);
  const runtime = await page.evaluate(() => {
    const urls = performance.getEntriesByType("resource").map(entry => entry.name);
    return {
      core: [...new Set(urls.filter(url => url.includes("/assets/js/shared/core-api.js")))],
      gate: [...new Set(urls.filter(url => url.includes("/assets/js/shared/availability-gate.js")))]
    };
  });
  expect(runtime.core).toHaveLength(1);
  expect(runtime.gate).toHaveLength(1);
  expect(runtime.core[0]).toContain("southstabr-core-api-v25");
  expect(runtime.gate[0]).toContain("availability-gate-r28");
});

test("repeated identical outage signals do not restart the seven-second recovery confirmation", async ({ page }) => {
  const healthUrl = "https://southstabr-core-ingress.southstabr-api.workers.dev/health";
  await page.route(healthUrl, route => route.fulfill({
    status: 200,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify({ ok: true, coreReady: true })
  }));
  await page.goto("/");
  const gate = page.locator("#southstabr-availability-gate");
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.show({ code: "test_unavailable" }));
  await expect(gate).toBeVisible();
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.show({ code: "test_unavailable" }));
  await expect(gate).toBeVisible();
  await expect(gate).toBeHidden({ timeout: 6000 });
});

test("fresh outage evidence cancels a pending recovery confirmation without hiding the gate", async ({ page }) => {
  const healthUrl = "https://southstabr-core-ingress.southstabr-api.workers.dev/health";
  await page.unroute(healthUrl);
  let healthy = false;
  let healthyResponses = 0;
  await page.route(healthUrl, route => {
    if (healthy) healthyResponses += 1;
    return route.fulfill({
      status: healthy ? 200 : 503,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(healthy
        ? { ok: true, coreReady: true }
        : { ok: false, coreReady: false, error: "test_unavailable" })
    });
  });

  await page.goto("/");
  const gate = page.locator("#southstabr-availability-gate");
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.show({ code: "test_unavailable" }));
  await expect(gate).toBeVisible();
  await page.waitForFunction(() => document.querySelector("#southstabr-availability-gate")?.dataset.checking === "false");
  healthy = true;
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.clear());
  await expect.poll(() => healthyResponses).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  healthy = false;
  await page.evaluate(() => window.SouthstabrAvailabilityGate?.show({ code: "test_unavailable_again" }));
  await expect(gate).toBeVisible();
  await page.waitForTimeout(8000);
  await expect(gate).toBeVisible();
});

test("Finance exposes D1 capacity state and a verified save-and-exit control", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__FINANCE_APP_READY__ === true);
  const banner = page.locator("#finance-capacity-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Local development");
  await expect(page.locator('[data-action="save-exit"]')).toBeVisible();
  await expect(page.locator('[data-action="save-exit"]')).toBeEnabled();
});

test("Finance distinguishes preventive admission pressure from database unavailability", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__FINANCE_APP_READY__ === true &&
    window.__FINANCE_STORAGE_STATE__?.mode === "local-development");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("finance:sync-state", {
    detail: {
      capacity: {
        state: "pressure", loadScore: 92, newSessionsAllowed: false,
        readsAllowed: true, writesAllowed: true, reason: "RESOURCE_CAPACITY_PRESSURE"
      },
      newSessionsPaused: true, writesPaused: false
    }
  })));
  await expect(page.locator("#finance-capacity-label")).toHaveText("Finance D1 · New sessions paused");
  await expect(page.locator("#finance-capacity-detail")).toContainText("Preventive admission limit");
  await expect(page.locator("#finance-capacity-meter")).toHaveJSProperty("value", 92);

  await page.evaluate(() => window.dispatchEvent(new CustomEvent("finance:sync-state", {
    detail: {
      capacity: {
        state: "critical", loadScore: 100, newSessionsAllowed: false,
        readsAllowed: false, writesAllowed: false, reason: "RESOURCE_DATABASE_UNAVAILABLE"
      },
      newSessionsPaused: true, writesPaused: true
    }
  })));
  await expect(page.locator("#finance-capacity-label")).toHaveText("Finance D1 · Database unavailable");
  await expect(page.locator("#finance-capacity-detail")).toContainText("database is unavailable");
});

test("Finance never implies writes are available while Obsidian capacity permission is unconfirmed", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__FINANCE_APP_READY__ === true &&
    window.__FINANCE_STORAGE_STATE__?.mode === "local-development");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("finance:sync-state", {
    detail: {
      capacity: {
        state: "unknown", loadScore: null, newSessionsAllowed: null,
        readsAllowed: null, writesAllowed: null, reason: "RESOURCE_STATE_UNAVAILABLE"
      },
      newSessionsPaused: false, writesPaused: false
    }
  })));
  await expect(page.locator("#finance-capacity-label")).toHaveText("Finance D1 · Write permission unconfirmed");
  await expect(page.locator("#finance-capacity-detail")).toContainText("has not confirmed Finance write permission");
  await expect(page.locator("#finance-capacity-detail")).not.toContainText("autosave batches");
  await expect(page.locator("#finance-capacity-meter")).toBeHidden();
});
