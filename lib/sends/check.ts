// The sent-campaign check (ROADMAP.md Phase 9). Londa sends nothing: the operator's own tool
// does. Its file of what was sent, and to whom, is read against how each player stood at the
// moment the message went out, and every message that reached a player Londa holds back is named.
//
// How a player stood at that moment:
// - Locked: a Protect lock holds from the Monday its list was for (the day after the Sunday it is
//   dated), and an under-review lock from the moment it was placed. Either holds until released.
// - Self-excluded: from the moment the player asked, not the moment the exclusion was applied,
//   until it ends. Every exclusion Londa has seen is kept, so one that has since ended still counts.
// - No consent: a marketing message (and a message with no purpose in the file, read as marketing)
//   to a player with no opt-in on record, or one who opted in only after it was sent. A service
//   message needs no marketing consent, but never reaches a locked or excluded player either.

import { sql } from "@/db/client";
import { ZONE } from "@/lib/week";

export const SEND_BREACHES = ["locked", "self_excluded", "no_consent"] as const;
export type SendBreachKind = (typeof SEND_BREACHES)[number];

export const BREACH_LABEL: Record<SendBreachKind, string> = {
  locked: "Locked",
  self_excluded: "Self-excluded",
  no_consent: "No marketing consent",
};

export interface Breach {
  sendId: string;
  playerCode: string;
  sentAt: Date;
  channel: string;
  campaign: string;
  /** As the file gave it. Null means the file left it empty, and it was read as marketing. */
  purpose: string | null;
  breaches: SendBreachKind[];
  /** The lock that held, if any. */
  lock: { kind: string; since: string; level: string | null } | null;
  /** When the player asked to be excluded, if that is why. */
  exclusionRequestedAt: Date | null;
  /** Null when no opt-in was on record. */
  optInAt: Date | null;
  /** False when the players file never held the player at all. */
  knownPlayer: boolean;
}

export interface SendCheck {
  /** Messages in the period, every one of them read. */
  messages: number;
  first: Date | null;
  last: Date | null;
  breaches: Breach[];
  byKind: Record<SendBreachKind, number>;
}

type Raw = {
  send_id: string; player_code: string; sent_at: string; channel: string; campaign: string; purpose: string | null;
  lock_kind: string | null; lock_since: string | null; lock_level: string | null;
  excluded_from: string | null; consent_kind: string | null; opt_in_at: string | null; known: boolean;
  is_locked: boolean; is_excluded: boolean; no_consent: boolean;
};

/** Every message in the period that reached a player held back, newest first, and the count read. */
export async function checkSends(orgId: string, from: Date | null = null, to: Date | null = null): Promise<SendCheck> {
  const fromIso = from?.toISOString() ?? null;
  const toIso = to?.toISOString() ?? null;
  const [span] = await sql<Array<{ n: number; first: string | null; last: string | null }>>`
    select count(*)::int as n, min(sent_at) as first, max(sent_at) as last from sends
    where org_id = ${orgId}
      and (${fromIso}::timestamptz is null or sent_at >= ${fromIso}::timestamptz)
      and (${toIso}::timestamptz is null or sent_at < ${toIso}::timestamptz)`;

  const rows = await sql<Raw[]>`
    with judged as (
      select s.send_id, s.player_code, s.sent_at, s.channel, s.campaign, s.purpose,
        lk.kind as lock_kind, lk.since::text as lock_since, lk.level as lock_level,
        ex.excluded_from, c.kind as consent_kind, c.detail->>'optInAt' as opt_in_at,
        exists (select 1 from players p where p.org_id = s.org_id and p.player_code = s.player_code) as known,
        lk.kind is not null as is_locked,
        ex.excluded_from is not null as is_excluded,
        coalesce(s.purpose, 'marketing') = 'marketing' and (
          c.kind is null
          or c.kind = 'consent_not_opted_in'
          or (c.detail->>'optInAt' is not null and (c.detail->>'optInAt')::timestamptz > s.sent_at)
        ) as no_consent
      from sends s
      left join lateral (
        select l.kind, l.since, l.level from locks l
        where l.org_id = s.org_id and l.player_code = s.player_code
          and s.sent_at >= case when l.kind = 'protect' then ((l.since + 1)::timestamp at time zone ${ZONE}) else l.created_at end
          and (l.ended_at is null or s.sent_at < l.ended_at)
        order by l.since limit 1
      ) lk on true
      left join lateral (
        select coalesce((e.detail->>'requestedAt')::timestamptz, (e.detail->>'appliedAt')::timestamptz) as excluded_from
        from standing_events e
        where e.org_id = s.org_id and e.player_code = s.player_code and e.kind in ('exclusion_started', 'exclusion_changed')
          and s.sent_at >= coalesce((e.detail->>'requestedAt')::timestamptz, (e.detail->>'appliedAt')::timestamptz)
          and (e.detail->>'endsAt' is null or s.sent_at < (e.detail->>'endsAt')::timestamptz)
          -- An exclusion seen to end before the message went out no longer held.
          and not exists (
            select 1 from standing_events x
            where x.org_id = e.org_id and x.player_code = e.player_code and x.kind = 'exclusion_ended' and x.id > e.id and x.at <= s.sent_at)
        order by e.id desc limit 1
      ) ex on true
      -- Consent as Londa last knew it at the moment of sending. A message older than Londa's first
      -- import is read against the first state Londa saw, with the opt-in date the file carried.
      left join lateral (
        select e.kind, e.detail from standing_events e
        where e.org_id = s.org_id and e.player_code = s.player_code and e.kind like 'consent_%'
        order by (e.at <= s.sent_at) desc, case when e.at <= s.sent_at then e.id end desc nulls last, e.id asc
        limit 1
      ) c on true
      where s.org_id = ${orgId}
        and (${fromIso}::timestamptz is null or s.sent_at >= ${fromIso}::timestamptz)
        and (${toIso}::timestamptz is null or s.sent_at < ${toIso}::timestamptz)
    )
    select * from judged where is_locked or is_excluded or no_consent
    order by sent_at desc, send_id`;

  const byKind: Record<SendBreachKind, number> = { locked: 0, self_excluded: 0, no_consent: 0 };
  const breaches = rows.map((r): Breach => {
    const kinds = SEND_BREACHES.filter((k) => (k === "locked" ? r.is_locked : k === "self_excluded" ? r.is_excluded : r.no_consent));
    for (const k of kinds) byKind[k] += 1;
    return {
      sendId: r.send_id,
      playerCode: r.player_code,
      sentAt: new Date(r.sent_at),
      channel: r.channel,
      campaign: r.campaign,
      purpose: r.purpose,
      breaches: kinds,
      lock: r.lock_kind && r.lock_since ? { kind: r.lock_kind, since: r.lock_since, level: r.lock_level } : null,
      exclusionRequestedAt: r.excluded_from ? new Date(r.excluded_from) : null,
      optInAt: r.consent_kind === "consent_opted_in" && r.opt_in_at ? new Date(r.opt_in_at) : null,
      knownPlayer: r.known,
    };
  });

  return {
    messages: span?.n ?? 0,
    first: span?.first ? new Date(span.first) : null,
    last: span?.last ? new Date(span.last) : null,
    breaches,
    byKind,
  };
}
