import { useEffect, useState } from 'react';

import { handleProblem } from './social';

export type HandleCheck = { tone: 'ok' | 'bad' | 'wait'; text: string } | null;

/**
 * Checks a username while it's being typed: shows "taken" or "available" a moment after typing stops.
 * Skips the check when the username is the person's current one.
 */
export function useHandleCheck(handle: string, userId?: string | null, current?: string | null): HandleCheck {
  const [state, setState] = useState<HandleCheck>(null);
  useEffect(() => {
    if (!handle || handle === current) return setState(null);
    let live = true;
    setState({ tone: 'wait', text: 'Checking…' });
    const t = setTimeout(async () => {
      const bad = await handleProblem(handle, userId).catch(() => '');
      if (live) setState(bad ? { tone: 'bad', text: bad } : { tone: 'ok', text: `✓ @${handle} is available.` });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [handle, userId, current]);
  return state;
}
