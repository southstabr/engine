import { DISPLAY_PREFERENCE_OPTIONS } from "./display-preferences.js";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

const SECTIONS = Object.freeze([
  Object.freeze({ id: "appearance", label: "Appearance", description: "Colour, readability, layout and motion." }),
  Object.freeze({ id: "language", label: "Language & currency", description: "Choose your interface language and financial profile." }),
  Object.freeze({ id: "financial", label: "Financial profile", description: "Set the assumptions used by forecasts and planning." }),
  Object.freeze({ id: "data", label: "Data & privacy", description: "Back up, restore and understand local storage." })
]);

function renderPreferenceGroup(key, title, description, choices, selected) {
  const options = choices.map(option =>
    '<button type="button" class="finance-preference-choice' + (selected === option.value ? ' is-selected' : '') +
    '" data-display-setting="' + key + '" data-display-value="' + option.value + '"' +
    ' aria-pressed="' + (selected === option.value ? 'true' : 'false') + '">' +
    '<span class="finance-preference-choice-mark" aria-hidden="true"></span>' +
    '<span class="finance-preference-choice-copy"><strong>' + escapeHtml(option.label) + '</strong>' +
    '<small>' + escapeHtml(option.description) + '</small></span></button>'
  ).join("");
  return '<section class="finance-preference-group"><header><h3>' + escapeHtml(title) +
    '</h3><p>' + escapeHtml(description) + '</p></header><div class="finance-preference-choices">' +
    options + '</div></section>';
}

function renderAppearance(preferences) {
  return '<section class="finance-settings-panel">' +
    '<div class="finance-settings-panel-heading"><p class="finance-overline">DISPLAY</p><h2>Make Finance feel right.</h2>' +
    '<p>These choices affect the interface only. Your financial records remain unchanged.</p></div>' +
    renderPreferenceGroup("theme", "Colour theme", "Choose how the workspace is presented.", DISPLAY_PREFERENCE_OPTIONS.theme, preferences.theme) +
    renderPreferenceGroup("textSize", "Text size", "Text controls belong here, not on the financial dashboard.", DISPLAY_PREFERENCE_OPTIONS.textSize, preferences.textSize) +
    renderPreferenceGroup("density", "Information density", "Choose how much breathing room you want between panels.", DISPLAY_PREFERENCE_OPTIONS.density, preferences.density) +
    renderPreferenceGroup("motion", "Motion", "Respect accessibility preferences without sacrificing clarity.", DISPLAY_PREFERENCE_OPTIONS.motion, preferences.motion) +
    '</section>';
}

function renderDataAndPrivacy() {
  return '<section class="finance-settings-panel">' +
    '<div class="finance-settings-panel-heading"><p class="finance-overline">YOUR INFORMATION</p><h2>Your records stay under your control.</h2>' +
    '<p>Finance stores personal financial records in encrypted Cloudflare D1. Browser-only preferences and any legacy data awaiting an explicit migration are identified separately.</p></div>' +
    '<div class="finance-privacy-facts">' +
    '<article><span class="finance-privacy-icon" aria-hidden="true">▣</span><div><strong>Account-bound cloud storage</strong><p>Your signed-in Finance records are encrypted and saved in Cloudflare D1, separately for each account and currency profile.</p></div></article>' +
    '<article><span class="finance-privacy-icon" aria-hidden="true">↗</span><div><strong>Cloud recovery and portable backups</strong><p>Scheduled recovery copies are maintained in Cloudflare. You can also export a separate backup when you want to move or archive your records.</p></div></article>' +
    '<article><span class="finance-privacy-icon" aria-hidden="true">⌁</span><div><strong>Restore with care</strong><p>Importing a backup replaces only the selected account and currency profile after validation. It does not change another account.</p></div></article>' +
    '</div>' +
    '<div class="finance-backup-actions"><button type="button" id="export" class="primary-button">Export financial backup</button>' +
    '<label class="finance-import-button">Restore from backup<input id="import-file" type="file" accept="application/json,.json"></label></div>' +
    '</section>';
}

export function renderSettingsPage({ section = "appearance", preferences, environmentSettings = "", financialProfile = "" }) {
  const active = SECTIONS.some(item => item.id === section) ? section : "appearance";
  const tabs = SECTIONS.map(item =>
    '<button type="button" class="finance-settings-tab' + (item.id === active ? ' is-active' : '') +
    '" data-settings-section="' + item.id + '"' + (item.id === active ? ' aria-current="page"' : '') + '>' +
    '<span>' + escapeHtml(item.label) + '</span><small>' + escapeHtml(item.description) + '</small></button>'
  ).join("");
  let content = renderAppearance(preferences);
  if (active === "language") content = environmentSettings;
  if (active === "financial") content = financialProfile;
  if (active === "data") content = renderDataAndPrivacy();
  return '<div class="finance-settings-page">' +
    '<header class="finance-settings-intro"><div><p class="finance-overline">WORKSPACE CONTROL</p>' +
    '<h2>Make Finance work the way you do.</h2><p>Manage the Finance experience and the assumptions behind your financial workspace.</p></div>' +
    '<button type="button" class="finance-settings-return" data-settings-back>Return to workspace <span aria-hidden="true">↗</span></button></header>' +
    '<div class="finance-settings-layout"><nav class="finance-settings-navigation" aria-label="Settings sections">' + tabs +
    '</nav><div class="finance-settings-content">' + content + '</div></div></div>';
}
