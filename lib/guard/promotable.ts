// Rule 1: the lock wins. Every list, export and draft that can put a player in front of a
// promotion passes through this one function. It is pure. Loading a player's standing from the
// database arrives with the tables that hold it (Phase 5), and so does the test that tries
// every door.

export const LOCK_REASONS = [
  "protect_concern",
  "protect_act_now",
  "self_excluded",
  "on_break",
  "under_review",
  "no_marketing_consent",
  "comparison_group",
] as const;
export type LockReason = (typeof LOCK_REASONS)[number];

/** Reasons that show a lock tag. The other two are refused here but are not locks on screen. */
export const VISIBLE_LOCKS: readonly LockReason[] = [
  "protect_concern",
  "protect_act_now",
  "self_excluded",
  "on_break",
  "under_review",
];

export const LOCK_REASON_LABEL: Record<LockReason, string> = {
  protect_concern: "On Protect at Concern",
  protect_act_now: "On Protect at Act now",
  self_excluded: "Self-excluded",
  on_break: "On a cooling-off break",
  under_review: "Under review",
  no_marketing_consent: "No marketing consent",
  comparison_group: "In this week's comparison group",
};

/** What is known about one player for one week. Anything not known for certain must be unsafe. */
export interface PlayerStanding {
  protectLevel: "none" | "watch" | "concern" | "act_now";
  selfExcluded: boolean;
  onBreak: boolean;
  underReview: boolean;
  /** True only when an opt-in is on record. An opt-out, or no record, is false. */
  marketingOptIn: boolean;
  inComparisonGroup: boolean;
}

export type Promotable = { ok: true } | { ok: false; reasons: LockReason[] };

export function promotable(standing: PlayerStanding): Promotable {
  const reasons: LockReason[] = [];
  if (standing.protectLevel === "act_now") reasons.push("protect_act_now");
  if (standing.protectLevel === "concern") reasons.push("protect_concern");
  if (standing.selfExcluded) reasons.push("self_excluded");
  if (standing.onBreak) reasons.push("on_break");
  if (standing.underReview) reasons.push("under_review");
  if (!standing.marketingOptIn) reasons.push("no_marketing_consent");
  if (standing.inComparisonGroup) reasons.push("comparison_group");
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}

/** A missing record is never read as permission. */
export const UNKNOWN_STANDING: PlayerStanding = {
  protectLevel: "none",
  selfExcluded: false,
  onBreak: false,
  underReview: false,
  marketingOptIn: false,
  inComparisonGroup: false,
};
