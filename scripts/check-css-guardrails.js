import { readFile } from "node:fs/promises";

const stylesheet = "src/bank-shell.css";
const css = await readFile(stylesheet, "utf8");
const importantCount = (css.match(/!important\\b/g) || []).length;
const rootTokenBlocks = (css.match(/:root\\b/g) || []).length;
const legacyNavigationSelectors = [".module-drawer", ".module-nav", ".sidebar", ".side-nav"];
const legacyMatches = legacyNavigationSelectors.filter(selector => css.includes(selector));

const failures = [];
if (importantCount !== 0) failures.push(`Active stylesheet contains ${importantCount} !important declarations; resolve the underlying cascade instead.`);
if (rootTokenBlocks !== 1) failures.push(`Expected one :root token block in ${stylesheet}, found ${rootTokenBlocks}.`);
if (legacyMatches.length) failures.push("Obsolete navigation selectors found: " + legacyMatches.join(", "));

if (failures.length) {
  failures.forEach(message => console.error("CSS guardrail: " + message));
  process.exitCode = 1;
} else {
  console.log(`CSS guardrails passed for the published stylesheet: no !important declarations, one token root, no obsolete navigation selectors.`);
}
