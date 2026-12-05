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
  "auth.signed_in": "Signed in",
  "auth.sign_in_refused": "Sign-in refused",
  "auth.signed_out": "Signed out",
  "auth.reset_requested": "Asked to reset the password",
  "auth.reset_refused": "Password reset refused",
  "auth.password_reset": "Reset the password",
  "auth.two_factor_on": "Set up the authenticator app",
  "auth.sign_in_reset": "Reset someone's sign-in",
  "member.invited": "Invited a member of staff",
  "member.roles_changed": "Changed a member's roles",
  "member.removed": "Removed a member of staff",
  "invite.revoked": "Withdrew an invitation",
  "invite.accepted": "Accepted an invitation",
  "org.created": "Created an operator",
  "org.licence_checked": "Recorded the licence check",
  "org.suspended": "Suspended an operator",
  "org.reinstated": "Reinstated an operator",
  "integration.saved": "Saved an integration",
  "integration.switched": "Switched an integration on or off",
  "integration.tested": "Tested an integration",
  "retention.set": "Recorded the retention period",
  "retention.reported": "Reported rows past the retention period",
  "retention.pruned": "Deleted rows past the retention period",
  "org.exit_started": "Started an operator's exit",
  "org.exported": "Exported an operator's records",
  "org.deleted": "Deleted an operator's data",
  "org.export_removed": "Removed an exit's export file",
  "breach.recorded": "Recorded a breach",
  "breach.step": "Recorded a step on a breach",
  "operator.opened": "Opened an operator's record",
  "org.details_changed": "Corrected an operator's details",
  "support.started": "Opened support access",
  "support.ended": "Ended support access",
  "auth.hold_lifted": "Lifted a hold on a sign-in",
  "auth.signed_out_everywhere": "Signed someone out everywhere",
  "connector.created": "Set up a connector",
  "connector.removed": "Removed a connector",
  "connector.key_changed": "Changed a connector's key",
  "connector.details_saved": "Saved a connector's server details",
  "connector.key_read": "Read a server's key for a connector",
  "connector.tested": "Tested a connector",
  "connector.switched": "Switched a connector on or off",
  "connector.schedule_changed": "Changed a connector's schedule",
  "connector.look_asked": "Asked a connector to look now",
  "connector.file_fetched": "A connector read a file",
  "connector.file_held": "A connector held a file for a person",
  "connector.look_failed": "A connector could not be read",
  "connector.recovered": "A connector can be read again",
  "connector.files_missing": "Files that were due did not come",
  "connector.checked_all": "Ran the connectors' check by hand",
  "weekly.sent": "Wrote the Monday email",
  "pack.reminded": "Reminded that an evidence pack is unsigned",
  "audit.anchored": "Wrote down the day's audit seal",
  "audit.seal_fetched": "Fetched the daily audit seals to keep outside",
  "audit.seal_held": "Held a seal kept outside against the audit log",
  "rhythm.checked_all": "Ran the weekly rhythm's check by hand",
  "api_key.created": "Made a key for an outside system",
  "api_key.revoked": "Revoked a key of an outside system",
  "lock.asked": "Asked whether a player may be promoted to",
};

export const AUDIT_ACTIONS = Object.keys(AUDIT_LABEL) as AuditAction[];

const SUBJECT: Record<string, string> = { player: "Player", promo_list: "Promo list", pack: "Pack", import: "Import", member: "Member", org_member: "Member", audit: "Audit log", rule_set: "Rule set", setting: "Setting", weeks: "Weeks", week: "Week", request: "Request", invitation: "Invitation", operator: "Operator", integration: "Integration", promotion: "Promotion of" };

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
