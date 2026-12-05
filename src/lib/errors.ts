/** Words for an error that a person can act on. Network failures ("Failed to fetch", "Network request failed")
 * become one friendly line instead of the raw message. */
const OFFLINE = /failed to fetch|network request failed|networkerror|load failed|fetch failed|network error|timed? ?out|internet connection appears to be offline|could not connect/i;
export const OFFLINE_TEXT = "Can't reach Chompo right now. Check your internet and try again.";

export function errText(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (!msg) return fallback;
  return OFFLINE.test(msg) ? OFFLINE_TEXT : msg;
}
