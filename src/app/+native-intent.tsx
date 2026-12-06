/**
 * Links from outside the app (widgets, the Live Activity, app shortcuts, Siri and Google Assistant) still open
 * chompo://today. Since 2026-12-06 Today is the first tab (route "/"), so send those links there.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (/^(?:chompo:\/\/|\/)?today\/?(?:[?#].*)?$/i.test(path) || /^chompo:\/\/\/today\b/i.test(path)) return '/';
  } catch {}
  return path;
}
