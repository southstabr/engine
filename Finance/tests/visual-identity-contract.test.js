import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MODULES, GROUPS } from "../src/finance/catalog.js";

const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
const shell = await readFile(new URL("../src/bank-shell.css", import.meta.url), "utf8");
const app = await readFile(new URL("../src/finance/app.js", import.meta.url), "utf8");
const bootstrap = await readFile(new URL("../src/finance/bootstrap.js", import.meta.url), "utf8");
const views = await readFile(new URL("../src/finance/views.js", import.meta.url), "utf8");

test("Finance starts only after SOUTHSTAR HUB membership and Cloudflare D1 storage are confirmed", () => {
  assert.match(page, /<html lang="en-CA">/);
  assert.match(page, /Finance · Personal finance/);
  assert.match(page, /bank-shell\.css/);
  assert.match(page, /startFinanceWorkspace/);
  assert.match(bootstrap, /requireHubMembership/);
  assert.match(bootstrap, /membership !== true && membership\?\.authorized !== true/);
  assert.match(bootstrap, /if \(membership !== true && membership\?\.authorized !== true\) return false;/);
  assert.match(bootstrap, /hub-access\.js/);
  assert.match(bootstrap, /initializeFinanceD1Sync/);
  assert.match(bootstrap, /initializeFinanceD1Sync\(membership === true \? null : membership\)/);
  assert.ok(bootstrap.indexOf("initializeFinanceD1Sync(") < bootstrap.indexOf('await import("./app.js")'), "Finance starts only after D1 storage is ready");
  assert.match(bootstrap, /await import\("\.\/app\.js"\)/);
  assert.doesNotMatch(page, /supabase|firebase/i);
});

test("the interface keeps its banking navigation and does not connect to personal banks", () => {
  assert.match(views, /data-nav="home"/);
  assert.match(views, /data-nav="money"/);
  assert.match(views, /data-nav="planning"/);
  assert.match(views, /data-nav="profiles"/);
  assert.match(views, /Accounts & activity/);
  assert.match(views, /Planning & decisions/);
  assert.doesNotMatch(views, /Connect your bank|Open banking|Link financial institution/i);
});

test("the twenty-four financial tools have unique IDs and are grouped", () => {
  assert.equal(MODULES.length, 24);
  assert.equal(new Set(MODULES.map(module => module.id)).size, 24);
  assert.equal(GROUPS.reduce((total, group) => total + group.modules.length, 0), 24);
  for (const id of ["transfers", "household", "groceries", "currency-intelligence"]) {
    assert.ok(MODULES.some(module => module.id === id));
  }
  assert.match(views, /All financial areas/);
  assert.doesNotMatch(views, /Twenty ways to stay organised|Tools for every part of your financial life|One action per tile|Small details, fewer surprises/);
});

test("the app stores local profile data and keeps external market data in its dedicated provider module", async () => {
  assert.match(app, /saveProfileState/);
  assert.match(app, /loadProfileIndex/);
  assert.match(views, /Export profile backup/);
  assert.doesNotMatch(app, /\bfetch\s*\(|XMLHttpRequest|supabase|firebase|plaid/i);
  const exchange = await readFile(new URL("../src/finance/exchange.js", import.meta.url), "utf8");
  assert.match(exchange, /AwesomeAPI/);
  assert.match(exchange, /Banco Central/);
  assert.match(exchange, /Frankfurter/);
  assert.match(exchange, /ExchangeRate-API/);
  assert.match(exchange, /summariseQuotes/);
});

test("the home launcher uses compact tiles rather than descriptive list cards", () => {
  assert.match(views, /workspace-link/);
  assert.doesNotMatch(views, /workspace-copy|<small>.*m\.subtitle/);
  assert.match(shell, /\.workspace-list \{ grid-template-columns:repeat\(4/);
  assert.match(shell, /\.workspace-link strong/);
  assert.match(shell, /@media \(max-width: 600px\)/);
  assert.match(shell, /\.balance-panel \{[\s\S]*?background: #203b30/);
  assert.doesNotMatch(shell, /\.balance-panel \{[^}]*linear-gradient|\.balance-panel::after \{[^}]*border-radius: 50%/);
});

test("the visual system has distinct household, grocery and FX layouts", () => {
  assert.match(shell, /\.household-roster/);
  assert.match(shell, /\.shopping-list-card/);
  assert.match(shell, /\.fx-consensus-grid/);
  assert.match(shell, /prefers-reduced-motion/);
  assert.doesNotMatch(shell, /@import|url\(["']?https?:\/\//i);
});
