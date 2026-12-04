// The fixed lists the daily work is recorded in. Fixed, so the evidence pack can count them.

/** Recorded actions on a Protect player (ROADMAP.md Appendix D). Each needs a note. */
export const PROTECT_ACTIONS = [
  "checked_in_by_phone",
  "sent_safer_gambling_message",
  "limit_offered",
  "limit_set",
  "break_applied",
  "referred_to_helpline",
  "reviewed_no_action_needed",
] as const;
export type ProtectAction = (typeof PROTECT_ACTIONS)[number];

export const PROTECT_ACTION_LABEL: Record<ProtectAction, string> = {
  checked_in_by_phone: "Checked in by phone",
  sent_safer_gambling_message: "Sent safer-gambling message",
  limit_offered: "Limit offered",
  limit_set: "Limit set",
  break_applied: "Break applied",
  referred_to_helpline: "Referred to the helpline",
  reviewed_no_action_needed: "Reviewed, no action needed",
};

/** How a Keep player was contacted. */
export const CONTACT_CHANNELS = ["sms", "whatsapp", "email", "app", "phone"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const CONTACT_CHANNEL_LABEL: Record<ContactChannel, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  email: "Email",
  app: "App message",
  phone: "Phone call",
};

export type WorkList = "keep" | "protect";

/** Where a Protect row stands. */
export type ProtectStatus = "open" | "in_hand" | "reviewed";
export const PROTECT_STATUS_LABEL: Record<ProtectStatus, string> = { open: "Open", in_hand: "In hand", reviewed: "Reviewed" };

export function protectStatus(lastAction: string | null): ProtectStatus {
  if (lastAction === null) return "open";
  return lastAction === "reviewed_no_action_needed" ? "reviewed" : "in_hand";
}

export const KEEP_LEVEL_LABEL = { likely: "Likely", very_likely: "Very likely" } as const;
export const PROTECT_LEVEL_LABEL = { watch: "Watch", concern: "Concern", act_now: "Act now" } as const;
