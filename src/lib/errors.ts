/** Words for an error that a person can act on. Network failures ("Failed to fetch", "Network request failed")
 * become one friendly line instead of the raw message. */
const OFFLINE = /failed to fetch|network request failed|networkerror|load failed|fetch failed|network error|timed? ?out|internet connection appears to be offline|could not connect/i;
export const OFFLINE_TEXT = "Can't reach Chompo right now. Check your internet and try again.";

/** Database and server wording that means nothing to a person (Aviv 2026-12-12: never show these). */
const TECH = /row[- ]level security|violates|duplicate key|constraint|jwt|permission denied|relation "|column "|syntax error|pgrst|postgres|sql|bucket|schema|invalid input|unauthori[sz]ed|forbidden|status code|internal server error|\b[45]\d\d\b|undefined is not|null is not|cannot read propert|is not a function/i;
const TOO_BIG = /payload too large|maximum allowed size|too large|entity too large|\b413\b/i;
export const TOO_BIG_TEXT = 'This video is too big to post. Try a shorter one.';

export function errText(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (!msg) return fallback;
  if (OFFLINE.test(msg)) return OFFLINE_TEXT;
  if (TOO_BIG.test(msg)) return TOO_BIG_TEXT;
  return TECH.test(msg) ? fallback : msg;
}
