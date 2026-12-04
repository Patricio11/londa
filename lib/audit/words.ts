// The audit log in words. Every action Londa writes has a label here, and a test checks that
// none is missing, so the Audit screen never shows a raw code.

import type { AuditAction } from "@/lib/audit/logAccess";

export const AUDIT_LABEL: Record<AuditAction, string> = {
  "demo.member_switched": "Switched demo member",
  "player.opened": "Opened a player page",
  "list.saved": "Saved a promo list",
  "list.exported": "Exported a promo list",
  "lock.released": "Released a Protect lock",
  "review.placed": "Placed a player under review",
  "review.ended": "Ended a review",
  "rules.changed": "Changed the rules",
  "settings.changed": "Changed a setting",
  "pack.generated": "Generated an evidence pack",
  "pack.signed": "Signed an evidence pack",
  "audit.exported": "Exported the audit log",
  "audit.checked": "Checked the seal of the audit log",
  "request.made": "Asked the platform owner",
  "request.granted": "Granted a request",
  "request.declined": "Declined a request",
  "request.withdrawn": "Withdrew a request",
  "import.committed": "Committed an import",
  "import.refused": "An import was refused",
  "owner.assigned": "Assigned an owner",
  "keep.contacted": "Marked a player contacted",
  "protect.action_recorded": "Recorded a Protect action",
  "import.uploaded": "Uploaded a file",
  "import.reopened": "Went back to an import's columns",
  "import.discarded": "Discarded an upload",
  "weeks.scored": "Scored the weekly lists",
  "lock.placed": "Locked a player",
  "pack.opened": "Opened an evidence pack to print",
  "pack.downloaded": "Downloaded an evidence pack",
  "assistant.asked": "Asked the assistant for filters",
  "access.refused": "Was refused",
};

export const AUDIT_ACTIONS = Object.keys(AUDIT_LABEL) as AuditAction[];

const SUBJECT: Record<string, string> = { player: "Player", promo_list: "Promo list", pack: "Pack", import: "Import", member: "Member", org_member: "Member", audit: "Audit log", rule_set: "Rule set", setting: "Setting", weeks: "Weeks", week: "Week", request: "Request" };

/** What the entry was about: "Player P-10134", "Pack 2026-11". A promo list or an import shows its name when the entry kept one. */
export function subjectWords(type: string | null, id: string | null, meta: Record<string, unknown> | null): string {
  if (!type) return "";
  if (type === "audit") return "Audit log";
  const name = typeof meta?.name === "string" ? meta.name : typeof meta?.fileName === "string" ? meta.fileName : null;
  const label = SUBJECT[type] ?? type;
  if (name && (type === "promo_list" || type === "import")) return `${label} ${name}`;
  // A long identifier says nothing to a reader.
  return id && id.length <= 24 ? `${label} ${id}` : label;
}
