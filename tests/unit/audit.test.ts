// Every action is recorded (the standing rule, made firm on 2026-12-04): a server action that
// changes anything writes to the audit log, and so does a refusal. This test reads every
// "use server" file and fails when a new action is added without a record.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS, AUDIT_LABEL } from "@/lib/audit/words";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path.replaceAll("\\", "/")] : [];
  });
}

/** Actions that write no audit entry themselves, with the reason. Reviewed by hand. */
const RECORDED_ELSEWHERE: Record<string, string> = {
  checkAction: "reads the uploaded file and keeps the result of the check; the upload and the commit are the records",
  commitAction: "runCommit in lib/import/flow.ts writes import.committed, and weeks.scored when it scores",
  discardAction: "abandonImport in lib/import/flow.ts writes import.discarded",
  previewRulesAction: "scores in a read-only transaction and writes nothing; a refusal inside it is recorded",
  signInAction: "the after-hook in lib/auth/server.ts writes auth.signed_in, or auth.sign_in_refused, for any way in",
  resetPasswordAction: "onPasswordReset in lib/auth/server.ts writes auth.password_reset",
  forgotPasswordAction: "sendResetPassword in lib/auth/server.ts writes auth.reset_requested, only when the address has an account",
  acceptInviteAction: "acceptInvitation in lib/auth/invitations.ts writes invite.accepted; the sign-in after it is the hook's",
  inviteMemberAction: "invite in lib/auth/invitations.ts writes member.invited; a refusal is recorded by admin()",
  inviteAdminAction: "invite in lib/auth/invitations.ts writes member.invited on both sides; a refusal is recorded by owner()",
  startTwoFactorAction: "keeps an unconfirmed key and switches nothing on; confirmTwoFactorAction records the app being set up",
  switchOrgAction: "changes only which of their own operators the person is looking at; nothing is changed or opened",
  startSupportAction: "startSupport in lib/support/support.ts writes support.started on both sides; a refusal is recorded by platformOwner()",
  endSupportAction: "endSupport in lib/support/support.ts writes support.ended on both sides",
  setDropKeyAction: "giveKey in app/(app)/platform/connector-actions.ts writes connector.key_changed on both sides; a refusal is recorded by platformOwner()",
  invitePlatformOwnerAction: "invite in lib/auth/invitations.ts writes member.invited; a refusal is recorded by platformOwner()",
};

describe("every action is recorded", () => {
  const files = ["app", "lib", "components"].flatMap(sources).filter((f) => /^\s*"use server";/.test(readFileSync(f, "utf8")));

  it("finds the server actions", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it("each exported action writes to the audit log", () => {
    const silent: string[] = [];
    for (const file of files) {
      const parts = readFileSync(file, "utf8").split(/^export async function /m).slice(1);
      for (const part of parts) {
        const name = part.slice(0, part.indexOf("("));
        // The body runs to the next top-level declaration.
        const body = part.split(/^(?:async function|function|const|export) /m)[0]!;
        if (name in RECORDED_ELSEWHERE) continue;
        // Helpers that write the entry: auditFor* (a person's sign-in events), both() and logBoth() (Londa's side and the operator's), writeForPerson() (every operator the person is staff at), record() (a connector's own entries, app/(app)/connectors/actions.ts).
        if (!/\b(log(Access|Refused|Scored)|auditFor(User|Email)|both|logBoth|writeForPerson|record)\(/.test(body)) silent.push(`${file}: ${name}`);
      }
    }
    expect(silent, "these server actions change something and write no audit entry").toEqual([]);
  });

  it("the import flow records an upload, a commit, a refusal and a discard", () => {
    const flow = readFileSync("lib/import/flow.ts", "utf8");
    for (const action of ["import.uploaded", "import.committed", "import.refused", "import.discarded", "weeks.scored"]) expect(flow, action).toContain(`"${action}"`);
  });

  it("a lock the rules place is written to the log by name", () => {
    expect(readFileSync("lib/run/run.ts", "utf8")).toContain('action: "lock.placed"');
  });

  it("every route that sends a file or a document out writes an entry", () => {
    const routes = ["app"].flatMap(sources).filter((f) => /route\.ts$/.test(f) && /\(app\)/.test(f));
    expect(routes.length).toBeGreaterThanOrEqual(3);
    for (const route of routes) expect(readFileSync(route, "utf8"), route).toMatch(/logAccess\(/);
  });

  it("every action has words, so the Audit screen never shows a code", () => {
    for (const action of AUDIT_ACTIONS) expect(AUDIT_LABEL[action].length, action).toBeGreaterThan(5);
    for (const action of ["lock.placed", "access.refused", "weeks.scored", "assistant.asked", "pack.opened"]) expect(AUDIT_ACTIONS).toContain(action);
  });
});
