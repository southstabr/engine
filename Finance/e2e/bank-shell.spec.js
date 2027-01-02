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
  expect(runtime.core[0]).toMatch(/southstabr-core-api-v\\d+/);
  expect(runtime.gate[0]).toContain("availability-gate-r24");
});

test("repeated identical outage signals do not restart the seven-second recovery confirmation", async ({ page }) => {
  const healthUrl = "https://southstabr-core-ingress.southstabr-api.workers.dev/health";
  await page.route(healthUrl, route => route.fulfill({
    status: 200,
    contentType: "application/json; charset=utf-8",