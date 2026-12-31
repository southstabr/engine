import test from "node:test";
import assert from "node:assert/strict";
import {
  applyDisplayPreferences,
  readDisplayPreferences,
  setDisplayPreference
} from "../src/app/settings/display-preferences.js";
import { initialiseReadabilityControls } from "../src/app/accessibility/readability.js";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function createRoot() {
  return { documentElement: { dataset: {} } };
}

test("FINANCE opens with a light banking theme and standard typography", () => {
  const storage = new MemoryStorage();
  assert.deepEqual(readDisplayPreferences(storage), {
    theme: "light", textSize: "normal", density: "comfortable", motion: "system"
  });
});

test("the new banking default is not overridden by a saved dark Atlas preference", () => {
  const storage = new MemoryStorage();
  storage.setItem("southstar.finance.display.theme.v1", "dark");
  assert.equal(readDisplayPreferences(storage).theme, "light");
});

test("an existing saved text-size preference is retained and applied", () => {
  const storage = new MemoryStorage();
  storage.setItem("spantial.readability-size.v1", "xlarge");
  const root = createRoot();
  const preferences = readDisplayPreferences(storage);
  applyDisplayPreferences(root, preferences);
  assert.equal(root.documentElement.dataset.textSize, "xlarge");
  assert.equal(root.documentElement.dataset.theme, "light");
});

test("theme, text size, density and motion settings persist independently", () => {
  const storage = new MemoryStorage();
  const root = createRoot();
  setDisplayPreference("theme", "dark", { storage, root });
  setDisplayPreference("textSize", "large", { storage, root });
  setDisplayPreference("density", "compact", { storage, root });
  setDisplayPreference("motion", "reduced", { storage, root });
  assert.deepEqual(readDisplayPreferences(storage), {
    theme: "dark", textSize: "large", density: "compact", motion: "reduced"
  });
  assert.deepEqual(root.documentElement.dataset, {
    theme: "dark", textSize: "large", density: "compact", motion: "reduced"
  });
});

test("unsupported display values cannot be persisted", () => {
  const storage = new MemoryStorage();
  const root = createRoot();
  assert.throws(() => setDisplayPreference("theme", "ultraviolet", { storage, root }), TypeError);
  assert.deepEqual(readDisplayPreferences(storage), {
    theme: "light", textSize: "normal", density: "comfortable", motion: "system"
  });
});

test("the shared SOUTHSTABR theme cookie overrides stale local values and receives FINANCE changes", () => {
  const storage = new MemoryStorage();
  storage.setItem("southstar.finance.display.theme.v2", "dark");
  const originalWindow = globalThis.window;
  let theme = "light";
  let notifications = 0;
  globalThis.window = {
    SouthstarPreferences: {
      read: () => ({ language: "en-CA", theme }),
      write: patch => {
        theme = patch.clearTheme ? null : patch.theme;
        return true;
      },
      notify: () => { notifications += 1; return true; }
    }
  };
  try {
    assert.equal(readDisplayPreferences(storage).theme, "light");
    const root = createRoot();
    setDisplayPreference("theme", "dark", { storage, root });
    assert.equal(theme, "dark");
    assert.equal(storage.getItem("southstar.finance.display.theme.v2"), null);
    assert.equal(root.documentElement.dataset.theme, "dark");
    assert.equal(notifications, 1);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test("the FINANCE device-theme option clears the shared override without losing its local choice", () => {
  const storage = new MemoryStorage();
  const originalWindow = globalThis.window;
  let theme = "dark";
  globalThis.window = {
    SouthstarPreferences: {
      read: () => ({ language: "en-CA", theme }),
      write: patch => {
        theme = patch.clearTheme ? null : patch.theme;
        return true;
      },
      notify: () => true
    }
  };
  try {
    const root = createRoot();
    setDisplayPreference("theme", "system", { storage, root });
    assert.equal(theme, null);
    assert.equal(storage.getItem("southstar.finance.display.theme.v2"), "system");
    assert.equal(root.documentElement.dataset.theme, "light");
    assert.equal(readDisplayPreferences(storage).theme, "system");
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test("Finance applies shared theme changes received from another same-origin tab", () => {
  const storage = new MemoryStorage();
  const listeners = new Map();
  const root = {
    documentElement: { dataset: {} },
    defaultView: {
      localStorage: storage,
      addEventListener: (name, callback) => listeners.set(name, callback),
      removeEventListener: name => listeners.delete(name)
    },
    querySelector: () => null
  };
  const originalWindow = globalThis.window;
  let theme = "light";
  globalThis.window = {
    SouthstarPreferences: {
      read: () => ({ language: "en-CA", theme }),
      write: () => true,
      notify: () => true
    }
  };
  try {
    const dispose = initialiseReadabilityControls(root);
    assert.equal(root.documentElement.dataset.theme, "light");
    theme = "dark";
    listeners.get("storage")?.({ key: "southstar.preferences.pulse.v1" });
    assert.equal(root.documentElement.dataset.theme, "dark");
    dispose();
    assert.equal(listeners.has("storage"), false);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
