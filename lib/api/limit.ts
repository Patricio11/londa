// How often one key may ask. Counted in this process's memory, a minute at a time: enough to stop
// a runaway loop in someone's CRM from filling the audit log. It is not a defence against a flood
// from many addresses, which is the front door's work (Caddy), not this file's.

/** How many players one key may ask about in a minute. */
export const PLAYERS_PER_MINUTE = 6000;
/** How many players one question may name. */
export const PLAYERS_PER_ASK = 500;
/** How many times a minute one network address may show something that is not a working key. */
export const BAD_KEYS_PER_MINUTE = 30;

const windows = new Map<string, { minute: number; n: number }>();

/** True when the caller may ask now. `cost` is how many players the question is about. */
export function mayAsk(who: string, cost: number, now: Date, limit = PLAYERS_PER_MINUTE): boolean {
  const minute = Math.floor(now.getTime() / 60_000);
  const held = windows.get(who);
  if (!held || held.minute !== minute) {
    // Forget the minutes that are over, so the map holds only who is asking now.
    if (windows.size > 5000) for (const [k, v] of windows) if (v.minute !== minute) windows.delete(k);
    windows.set(who, { minute, n: cost });
    return cost <= limit;
  }
  if (held.n + cost > limit) return false;
  held.n += cost;
  return true;
}

/** For tests. */
export function forgetAsks(): void {
  windows.clear();
}
