// The one place that reads the time. Everything else takes a Clock.
// An ESLint rule refuses `new Date()` and `Date.now()` in every other file.

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export function fixedClock(iso: string): Clock {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) throw new Error(`fixedClock: not a date: ${iso}`);
  return { now: () => new Date(at.getTime()) };
}

// LONDA_FIXED_NOW pins the clock for tests and for repeatable demos.
export function getClock(): Clock {
  const pinned = process.env.LONDA_FIXED_NOW;
  return pinned ? fixedClock(pinned) : systemClock;
}
