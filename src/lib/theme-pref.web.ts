export type ThemePref = 'auto' | 'light' | 'dark';
const KEY = 'snapspoon:theme';

export function readThemePref(): ThemePref {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    // Light is the main look. "Auto" (follow the phone) and dark are options in Settings.
    return v === 'auto' || v === 'dark' ? v : 'light';
  } catch {
    return 'light';
  }
}

export async function setThemePref(p: ThemePref) {
  try { globalThis.localStorage?.setItem(KEY, p); } catch {}
  globalThis.location?.reload();
}
