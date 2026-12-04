"use server";

// Previewing and saving a rule change (ROADMAP.md Phase 8.1). The server works the change out
// again from what was asked: it never trusts a rule set sent by the page.

import { revalidatePath } from "next/cache";
import { setAiFiltersOn } from "@/db/queries/orgs";
import { aiConfigured } from "@/lib/ai/filters";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { previewRules, type RulePreview } from "@/lib/rules/preview";
import { applyChanges, differences, type RuleChanges } from "@/lib/rules/spec";
import { getCurrentRules, saveRuleSet } from "@/lib/rules/store";
import { getSession } from "@/lib/session";

export type PreviewResult = { ok: true; preview: RulePreview | null; changes: string[] } | { ok: false; error: string };
export type SaveResult = { ok: true; version: number } | { ok: false; error: string };

async function changed(changes: RuleChanges) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "rules.change")) {
    await logRefused(session, "Your role does not change the rules.");
    return { ok: false as const, error: "Your role does not change the rules." };
  }
  const base = await getCurrentRules(session.org.id);
  const applied = applyChanges(base, changes ?? {}, { protectionOfficer: session.member.roles.includes("protection_officer") });
  if (!applied.ok) {
    await logRefused(session, applied.error);
    return applied;
  }
  const words = differences(base, applied.rules);
  if (words.length === 0) return { ok: false as const, error: "Nothing was changed." };
  return { ok: true as const, session, base, rules: applied.rules, words };
}

export async function previewRulesAction(changes: RuleChanges): Promise<PreviewResult> {
  const result = await changed(changes);
  if (!result.ok) return result;
  return { ok: true, preview: await previewRules(result.session.org.id, result.rules), changes: result.words.map((w) => w.words) };
}

export async function saveRulesAction(changes: RuleChanges, noteAsked: string, baseVersion: number): Promise<SaveResult> {
  const result = await changed(changes);
  if (!result.ok) return result;
  const note = String(noteAsked ?? "").trim();
  if (note.length < 10) return { ok: false, error: "Write a note of at least 10 characters saying why the rules are changing." };
  if (note.length > 500) return { ok: false, error: "Keep the note under 500 characters." };
  const { session } = result;
  const saved = await saveRuleSet(session.org.id, session.member.id, result.rules, note, Number(baseVersion), getClock().now());
  if (!saved.ok) return saved;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "rules.changed", subject: { type: "rule_set", id: `version ${saved.version}` },
    reason: note, meta: { version: saved.version, from: Number(baseVersion), changes: result.words.map((w) => w.words) },
  });
  revalidatePath("/rules");
  return { ok: true, version: saved.version };
}

/** Plain-language filters, on or off. For an operator admin, and only where the environment has a key. */
export async function setAiFiltersAction(on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await getSession();
  if (!session) return { ok: false, error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin switches plain-language filters on or off.");
    return { ok: false, error: "Only an operator admin switches plain-language filters on or off." };
  }
  if (on === true && !aiConfigured()) return { ok: false, error: "This environment has no key for the assistant, so it cannot be switched on." };
  await setAiFiltersOn(session.org.id, on === true);
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "settings.changed", subject: { type: "setting", id: "Plain-language filters" },
    reason: on === true ? "Switched on" : "Switched off",
  });
  revalidatePath("/rules");
  revalidatePath("/lists/new");
  return { ok: true };
}
