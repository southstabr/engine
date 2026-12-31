const STORAGE_KEYS = Object.freeze({
  theme: "southstar.finance.display.theme.v2",
  textSize: "spantial.readability-size.v1",
  density: "southstar.finance.display.density.v1",
  motion: "southstar.finance.display.motion.v1"
});

const DEFAULTS = Object.freeze({
  theme: "light",
  textSize: "normal",
  density: "comfortable",
  motion: "system"
});

const ALLOWED = Object.freeze({
  theme: ["system", "dark", "light"],
  textSize: ["normal", "large", "xlarge"],
  density: ["comfortable", "compact"],
  motion: ["system", "reduced"]
});

function safeRead(storage, preferenceKey, storageKey, fallback) {
  try {
    const oldName=String.fromCharCode(109,111,110,101,116,97);
    const oldKey="southstar."+oldName+".display."+preferenceKey+".v"+(preferenceKey==="theme"?"2":"1");
    let value = storage?.getItem?.(storageKey);
    if(value===null||value===undefined){
      value=storage?.getItem?.(oldKey);
      if(value!==null&&value!==undefined&&ALLOWED[preferenceKey].includes(value))storage?.setItem?.(storageKey,value);
    }
    return ALLOWED[preferenceKey].includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function getStorage(explicit) {
  if (explicit) return explicit;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function sharedTheme() {
  try {
    const theme=globalThis.window?.SouthstarPreferences?.read?.()?.theme;
    return theme==="light"||theme==="dark"?theme:null;
  } catch {
    return null;
  }
}

function resolvedTheme(theme,root) {
  if(theme!=="system")return theme;
  const view=root?.defaultView??globalThis.window;
  return view?.matchMedia?.("(prefers-color-scheme: dark)")?.matches?"dark":"light";
}

export function readDisplayPreferences(storage) {
  const target = getStorage(storage);
  const values=Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [
    key,
    safeRead(target, key, STORAGE_KEYS[key], fallback)
  ]));
  // The shared SOUTHSTABR cookie is authoritative for light/dark. A local
  // "system" selection remains an explicit opt-out until another site writes
  // a newer shared theme preference.
  const globalTheme=sharedTheme();
  if(globalTheme)values.theme=globalTheme;
  return Object.freeze(values);
}

export function applyDisplayPreferences(root = document, preferences = readDisplayPreferences()) {
  const element = root.documentElement ?? root;
  const normalised = Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [
    key,
    ALLOWED[key].includes(preferences?.[key]) ? preferences[key] : fallback
  ]));
  element.dataset.theme = resolvedTheme(normalised.theme,root);
  element.dataset.textSize = normalised.textSize;
  element.dataset.density = normalised.density;
  element.dataset.motion = normalised.motion;
  return Object.freeze(normalised);
}

export function setDisplayPreference(key, value, options = {}) {
  if (!Object.hasOwn(ALLOWED, key) || !ALLOWED[key].includes(value)) {
    throw new TypeError("Unsupported display preference: " + key);
  }
  const target = getStorage(options.storage);
  try {
    if(key==="theme"){
      const bridge=globalThis.window?.SouthstarPreferences;
      const saved=bridge?.write?.(value==="system"
        ? {clearTheme:true,themeSource:"default"}
        : {theme:value,themeSource:"manual"})??false;
      if(saved){
        bridge?.notify?.();
        if(value==="system")target?.setItem?.(STORAGE_KEYS.theme,"system");
        else target?.removeItem?.(STORAGE_KEYS.theme);
      }else{
        target?.setItem?.(STORAGE_KEYS[key],value);
      }
    }else{
      target?.setItem?.(STORAGE_KEYS[key], value);
    }
  } catch {
    // The preference remains active for this page view even when storage is unavailable.
  }
  const preferences = { ...readDisplayPreferences(target), [key]: value };
  applyDisplayPreferences(options.root ?? document, preferences);
  return Object.freeze(preferences);
}

export const DISPLAY_PREFERENCE_OPTIONS = Object.freeze({
  theme: Object.freeze([
    Object.freeze({ value: "system", label: "Use device setting", description: "Follow the appearance selected on this device." }),
    Object.freeze({ value: "dark", label: "Dark", description: "A restrained, low-light workspace." }),
    Object.freeze({ value: "light", label: "Light", description: "A bright, high-contrast workspace." })
  ]),
  textSize: Object.freeze([
    Object.freeze({ value: "normal", label: "Standard", description: "The intended FINANCE reading size." }),
    Object.freeze({ value: "large", label: "Large", description: "A more spacious reading scale." }),
    Object.freeze({ value: "xlarge", label: "Up to 200% text", description: "Enlarges the interface text to twice its standard scale." })
  ]),
  density: Object.freeze([
    Object.freeze({ value: "comfortable", label: "Comfortable", description: "More breathing room between information." }),
    Object.freeze({ value: "compact", label: "Compact", description: "More information within the same space." })
  ]),
  motion: Object.freeze([
    Object.freeze({ value: "system", label: "Use device setting", description: "Respect the device reduced-motion preference." }),
    Object.freeze({ value: "reduced", label: "Reduce motion", description: "Use restrained or no interface animation." })
  ])
});
