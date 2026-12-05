// The audit log's daily seals, for the operator's own system to fetch and keep (ROADMAP.md Phase
// 14, "the audit seal, kept outside"). A copy kept where Londa cannot write is what catches a log
// that was sealed again from end to end: held against the log later, it no longer matches.
//
//   GET /api/v1/audit-seal          the newest 31 days
//   GET /api/v1/audit-seal?days=7   fewer or more, up to 366

import { auditHead } from "@/db/queries/audit";
import { inOrg } from "@/db/context";
import { enter, keyActor, no, yes } from "@/lib/api/door";
import { noteUse } from "@/lib/api/keys";
import { mayAsk } from "@/lib/api/limit";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { listAnchors } from "@/lib/rhythm/anchors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const who = await enter(request);
  if (who instanceof Response) return who;
  const asked = new URL(request.url).searchParams.get("days");
  const days = asked === null ? 31 : Number(asked);
  if (!Number.isInteger(days) || days < 1 || days > 366) return no(400, "days is a whole number from 1 to 366.");
  const now = getClock().now();
  if (!mayAsk(`key:${who.key.id}`, 1, now)) return no(429, "This key has asked too often this minute. Wait a minute.", { "retry-after": "60" });
  const { orgId, key } = who;
  return inOrg(orgId, async () => {
    const [anchors, head] = await Promise.all([listAnchors(orgId, days), auditHead(orgId)]);
    await logAccess({
      orgId, actor: keyActor(key), action: "audit.seal_fetched", subject: { type: "audit", id: "daily seals" },
      reason: `Fetched ${anchors.length} daily ${anchors.length === 1 ? "seal" : "seals"} to keep outside Londa`, meta: { key: key.id, days: anchors.length },
    });
    await noteUse(orgId, key.id, 1, now);
    return yes({
      as_of: now.toISOString(),
      // The log as it stands this instant. It moves with every entry, this fetch included: the daily seals are the ones to keep.
      now: { entries: head.entries, seal: head.seal },
      days: anchors.map((a) => ({ day: a.day, entries: a.entries, seal: a.seal })),
    });
  });
}
