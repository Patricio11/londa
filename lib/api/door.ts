// The way in for an operator's own systems. A request shows a key ("Authorization: Bearer ...");
// this says whose it is, or answers no. A real key that has been revoked, or whose operator is
// not active, is written to that operator's audit log, so a system still using an old key is seen.

import { inOrg } from "@/db/context";
import { logAccess } from "@/lib/audit/logAccess";
import { type ApiKey, whoIs } from "@/lib/api/keys";
import { BAD_KEYS_PER_MINUTE, mayAsk } from "@/lib/api/limit";
import { requestIp } from "@/lib/auth/limits";
import { getClock } from "@/lib/clock";

export const no = (status: number, error: string, extra: Record<string, string> = {}): Response =>
  Response.json({ error }, { status, headers: { "cache-control": "no-store", ...extra } });

export const yes = (body: unknown): Response => Response.json(body, { headers: { "cache-control": "no-store" } });

/** The name a key's questions are written under in the audit log. */
export const keyActor = (key: ApiKey) => ({ id: null, displayName: `Key: ${key.name}` });

/** Who is asking, or the answer to send instead. */
export async function enter(request: Request): Promise<{ orgId: string; key: ApiKey } | Response> {
  const now = getClock().now();
  const shown = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const who = shown ? await whoIs(shown) : ({ ok: false, why: "not_a_key" } as const);
  if (who.ok) return { orgId: who.orgId, key: who.key };

  const ip = (await requestIp()) ?? "unknown";
  if (!mayAsk(`bad:${ip}`, 1, now, BAD_KEYS_PER_MINUTE)) return no(429, "Too many requests without a working key. Wait a minute.", { "retry-after": "60" });
  if ("orgId" in who && who.orgId) {
    const orgId = who.orgId;
    const why = who.why === "revoked" ? `The key ${who.name} was shown after it was revoked.` : `The key ${who.name} was shown while the operator is not active.`;
    await inOrg(orgId, () => logAccess({ orgId, actor: { id: null, displayName: `Key: ${who.name}` }, action: "access.refused", subject: { type: "api", id: new URL(request.url).pathname }, reason: why, meta: { refused: who.why } }));
  }
  if (!shown) return no(401, "Show a key: the header Authorization, with the word Bearer and then the key.", { "www-authenticate": "Bearer" });
  return no(401, who.why === "revoked" ? "This key has been revoked." : who.why === "operator_not_active" ? "This operator is not active." : "This is not a key Londa knows.", { "www-authenticate": "Bearer" });
}
