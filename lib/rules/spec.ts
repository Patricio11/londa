// What may be changed in a rule set, and how far (ROADMAP.md Phase 8.1). Each signal has one
// threshold that can be moved, inside a permitted range, and can be switched on or off. The
// rest of a signal's numbers stay as shipped: several of them are tied to how much history the
// weekly run reads, and moving them would ask the engine for data it does not load.
//
// The ranges are starting points, like the defaults. They have not been tested on real data.

import { type RuleSet, SIGNAL_NAME } from "@/lib/engine/rules";
import { KEEP_SIGNALS, PROTECT_SIGNALS, type SignalId } from "@/lib/engine/types";
import { formatCount } from "@/lib/format";

export const ALL_SIGNALS: readonly SignalId[] = [...KEEP_SIGNALS, ...PROTECT_SIGNALS];
export const isProtectSignal = (id: SignalId) => (PROTECT_SIGNALS as readonly string[]).includes(id);

export type Unit = "days" | "times" | "multiple" | "percent" | "count" | "hours";

export interface Threshold {
  /** The key inside the signal's rule. */
  key: string;
  /** What the number is, in words. */
  label: string;
  min: number;
  max: number;
  step: number;
  unit: Unit;
}

/** The one threshold of each signal that can be moved. P10 is off and has none. */
export const THRESHOLD: Record<SignalId, Threshold | null> = {
  K1: { key: "gapMultiple", label: "Times the usual gap", min: 1.5, max: 4, step: 0.5, unit: "multiple" },
  K2: { key: "ratio", label: "Share of the usual deposit", min: 0.3, max: 0.7, step: 0.05, unit: "percent" },
  K3: { key: "minFailed", label: "Failed deposits", min: 2, max: 5, step: 1, unit: "count" },
  K4: { key: "quietDays", label: "Days without a bet", min: 2, max: 10, step: 1, unit: "days" },
  K5: { key: "noDepositDays", label: "Days without a deposit", min: 5, max: 21, step: 1, unit: "days" },
  K6: { key: "minHabitDays", label: "Weeks of the six with the habit", min: 4, max: 6, step: 1, unit: "count" },
  K7: { key: "noSecondWithinDays", label: "Days without a second deposit", min: 7, max: 21, step: 1, unit: "days" },
  P1: { key: "growth", label: "Weekly growth", min: 1.25, max: 2, step: 0.05, unit: "multiple" },
  P2: { key: "minDeposits", label: "Deposits in one day", min: 3, max: 10, step: 1, unit: "count" },
  P3: { key: "times", label: "Times in 7 days", min: 2, max: 5, step: 1, unit: "times" },
  P4: { key: "times", label: "Withdrawals cancelled", min: 1, max: 4, step: 1, unit: "count" },
  P5: { key: "share", label: "Share of bets at night", min: 0.25, max: 0.6, step: 0.05, unit: "percent" },
  P6: { key: "times", label: "Times in 14 days", min: 1, max: 4, step: 1, unit: "times" },
  P7: { key: "multiple", label: "Times the usual stake", min: 1.5, max: 4, step: 0.5, unit: "multiple" },
  P8: { key: "times", label: "Times in 30 days", min: 1, max: 4, step: 1, unit: "times" },
  P9: { key: "minHours", label: "Hours in one sitting", min: 2, max: 8, step: 0.5, unit: "hours" },
  P10: null,
  P11: { key: "times", label: "Times in 14 days", min: 2, max: 5, step: 1, unit: "times" },
  P12: { key: "minRoundsPerMinute", label: "Rounds a minute", min: 6, max: 24, step: 1, unit: "count" },
  P13: { key: "recentShare", label: "Share of the stake on casino games", min: 0.4, max: 0.8, step: 0.05, unit: "percent" },
  P14: { key: "multiple", label: "Times the usual week's loss", min: 2, max: 5, step: 0.5, unit: "multiple" },
  P15: { key: "growth", label: "Weekly growth", min: 1.25, max: 2, step: 0.05, unit: "multiple" },
};

type Rule = { on: boolean; offBecause?: string } & Record<string, unknown>;
const ruleOf = (rules: RuleSet, id: SignalId) => rules[id] as unknown as Rule;

export function thresholdValue(rules: RuleSet, id: SignalId): number | null {
  const t = THRESHOLD[id];
  if (!t) return null;
  const v = ruleOf(rules, id)[t.key];
  return typeof v === "number" ? v : null;
}

/** True for a signal that cannot be switched on: it is off for a reason no setting removes. */
export function isFixedOff(rules: RuleSet, id: SignalId): boolean {
  return typeof ruleOf(rules, id).offBecause === "string";
}

export function formatThreshold(t: Threshold, value: number): string {
  switch (t.unit) {
    case "percent":
      return `${Math.round(value * 100)}%`;
    case "multiple":
      return `${String(Math.round(value * 100) / 100)} times`;
    case "days":
      return value === 1 ? "1 day" : `${formatCount(value)} days`;
    case "times":
      return value === 1 ? "once" : value === 2 ? "twice" : `${formatCount(value)} times`;
    case "count":
      return formatCount(value);
    case "hours":
      return value === 1 ? "1 hour" : `${String(value)} hours`;
  }
}

/** What someone asked to change: the switch and the threshold of any signal. Anything left out stays. */
export interface RuleChanges {
  on?: Partial<Record<SignalId, boolean>>;
  value?: Partial<Record<SignalId, number>>;
}

/** Floating point steps: 0.3 + 0.05 * n is compared after rounding to the step's own precision. */
const onStep = (t: Threshold, value: number) => {
  const steps = (value - t.min) / t.step;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
};
const tidy = (value: number) => Math.round(value * 1000) / 1000;

export type Applied = { ok: true; rules: RuleSet } | { ok: false; error: string };

/**
 * The rule set with the changes made. Refused when a value is outside its permitted range, when
 * a signal that is fixed off is switched on, or when a Protect signal is touched by someone who
 * is not a protection officer.
 */
export function applyChanges(base: RuleSet, changes: RuleChanges, who: { protectionOfficer: boolean }): Applied {
  const next = JSON.parse(JSON.stringify(base)) as RuleSet;
  for (const id of ALL_SIGNALS) {
    const rule = ruleOf(next, id);
    const t = THRESHOLD[id];
    const on = changes.on?.[id];
    const value = changes.value?.[id];
    const touched = (on !== undefined && on !== rule.on) || (value !== undefined && t !== null && tidy(value) !== rule[t.key]);
    if (!touched) continue;
    if (isProtectSignal(id) && !who.protectionOfficer) return { ok: false, error: `Only a protection officer changes a Protect signal. ${SIGNAL_NAME[id]} was left as it is.` };
    if (on !== undefined && on !== rule.on) {
      if (typeof on !== "boolean") return { ok: false, error: "A signal is either on or off." };
      if (on && isFixedOff(base, id)) return { ok: false, error: `${SIGNAL_NAME[id]} cannot be switched on. ${rule.offBecause}` };
      rule.on = on;
    }
    if (value !== undefined && t !== null && tidy(value) !== rule[t.key]) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < t.min - 1e-9 || value > t.max + 1e-9 || !onStep(t, value)) {
        return { ok: false, error: `${SIGNAL_NAME[id]}: ${t.label.toLowerCase()} must be between ${formatThreshold(t, t.min)} and ${formatThreshold(t, t.max)}.` };
      }
      rule[t.key] = tidy(value);
    }
  }
  return { ok: true, rules: next };
}

export interface RuleDifference {
  signalId: SignalId;
  /** "Rhythm break: times the usual gap from 2 times to 3 times." */
  words: string;
}

/** Every difference between two rule sets that this screen can make, in words. */
export function differences(before: RuleSet, after: RuleSet): RuleDifference[] {
  const out: RuleDifference[] = [];
  for (const id of ALL_SIGNALS) {
    const a = ruleOf(before, id);
    const b = ruleOf(after, id);
    if (a.on !== b.on) out.push({ signalId: id, words: `${SIGNAL_NAME[id]}: switched ${b.on ? "on" : "off"}.` });
    const t = THRESHOLD[id];
    if (t && a[t.key] !== b[t.key]) {
      out.push({ signalId: id, words: `${SIGNAL_NAME[id]}: ${t.label.toLowerCase()} from ${formatThreshold(t, a[t.key] as number)} to ${formatThreshold(t, b[t.key] as number)}.` });
    }
  }
  return out;
}

/** The changes that turn one rule set into another, in the shape applyChanges reads. */
export function changesBetween(before: RuleSet, after: RuleSet): RuleChanges {
  const changes: Required<RuleChanges> = { on: {}, value: {} };
  for (const id of ALL_SIGNALS) {
    const a = ruleOf(before, id);
    const b = ruleOf(after, id);
    if (a.on !== b.on) changes.on[id] = b.on;
    const t = THRESHOLD[id];
    if (t && a[t.key] !== b[t.key]) changes.value[id] = b[t.key] as number;
  }
  return changes;
}
