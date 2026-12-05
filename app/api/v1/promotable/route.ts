// May this player be promoted to? Asked by an operator's own system before a promotion goes out
// (ROADMAP.md Phase 14, "the lock, asked from outside"). Read-only: nothing an asker sends can
// change a player's standing. Every question is written to the operator's audit log.
//
//   GET  /api/v1/promotable?player=<code>
//   POST /api/v1/promotable   {"players": ["<code>", ...]}   up to 500

import { inOrg } from "@/db/context";
import { enter, keyActor, no, yes } from "@/lib/api/door";
import { noteUse } from "@/lib/api/keys";
import { mayAsk, PLAYERS_PER_ASK } from "@/lib/api/limit";
import { type Asked, askPromotable, isCode, REASON_WORDS } from "@/lib/api/promotable";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatCount } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const shape = (asked: Asked, now: Date) => ({
  week: asked.week.id,
  as_of: now.toISOString(),
  lists_current: asked.current,
});
const answerOf = (a: Asked["answers"][number]) => ({ player: a.player, promotable: a.promotable, reasons: a.reasons, why: a.reasons.map((r) => REASON_WORDS[r]) });

async function answer(request: Request, codes: string[], one: boolean): Promise<Response> {
  const who = await enter(request);
  if (who instanceof Response) return who;
  const now = getClock().now();
  if (!mayAsk(`key:${who.key.id}`, codes.length, now)) return no(429, "This key has asked about too many players this minute. Wait a minute.", { "retry-after": "60" });
  const { orgId, key } = who;
  return inOrg(orgId, async () => {
    const asked = await askPromotable(orgId, codes, now);
    const refused = asked.answers.filter((a) => !a.promotable);
    if (one) {
      const a = asked.answers[0]!;
      await logAccess({
        orgId, actor: keyActor(key), action: "lock.asked", subject: { type: "player", id: a.player },
        reason: a.promotable ? "May be promoted to" : `May not be promoted to: ${a.reasons.map((r) => REASON_WORDS[r]).join(", ")}`,
        meta: { key: key.id, promotable: a.promotable, reasons: a.reasons, week: asked.week.id },
      });
    } else {
      await logAccess({
        orgId, actor: keyActor(key), action: "lock.asked", subject: { type: "players", id: `${formatCount(codes.length)} players` },
        reason: `Asked about ${formatCount(codes.length)} players: ${formatCount(codes.length - refused.length)} may be promoted to, ${formatCount(refused.length)} may not`,
        // Who was refused and why is kept, so a promotion that went out anyway can be held against it.
        meta: { key: key.id, week: asked.week.id, asked: codes.length, refused: Object.fromEntries(refused.map((a) => [a.player, a.reasons])) },
      });
    }
    await noteUse(orgId, key.id, codes.length, now);
    return yes(one ? { ...answerOf(asked.answers[0]!), ...shape(asked, now) } : { ...shape(asked, now), answers: asked.answers.map(answerOf) });
  });
}

export async function GET(request: Request): Promise<Response> {
  const player = new URL(request.url).searchParams.get("player");
  if (!isCode(player)) return (await refuseAfterKey(request)) ?? no(400, "Name the player: ?player= and the player's code.");
  return answer(request, [player], true);
}

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { players?: unknown } | null;
  const players = body?.players;
  const bad =
    !Array.isArray(players) || players.length === 0
      ? 'Send the players as JSON: {"players": ["code", "code"]}.'
      : players.length > PLAYERS_PER_ASK
        ? `Ask about at most ${PLAYERS_PER_ASK} players at a time.`
        : !players.every(isCode)
          ? "Every player is a code: text with no spaces, up to 100 characters."
          : null;
  if (bad) return (await refuseAfterKey(request)) ?? no(400, bad);
  return answer(request, [...new Set(players as string[])], false);
}

/** A malformed question is still told about its key first, so nothing is learned without one. */
async function refuseAfterKey(request: Request): Promise<Response | null> {
  const who = await enter(request);
  return who instanceof Response ? who : null;
}
