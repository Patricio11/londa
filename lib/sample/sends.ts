// The seventh sample file (ROADMAP.md Phase 9): what the sample bookmaker's own sending tool sent,
// and to whom. Weekly campaigns go to players who opted in. A few planted messages reach players
// Londa holds back, each with the answer Londa must give, and a few planted controls look close
// but are allowed, so the check is proven in both directions.

import { atLocal, type Ms, type PlayerRow, type Sink } from "@/lib/sample/ledger";
import { plantedCodeOf } from "@/lib/sample/planted";
import { makeRng, mix } from "@/lib/sample/rng";
import { formatDayShort } from "@/lib/format";
import type { LocalDay } from "@/lib/week";

export type SendChannel = "sms" | "whatsapp" | "email" | "app" | "push" | "other";
export type SendPurpose = "marketing" | "service";

export interface SendRow {
  send_id: string;
  player_code: string;
  sent_at: Ms;
  channel: SendChannel;
  campaign: string;
  purpose: SendPurpose | null;
}

/** Why a message should not have reached the player. Null: it was allowed. */
export type SendBreach = "locked" | "self_excluded" | "no_consent";

export interface PlantedSend {
  sendId: string;
  code: string;
  pattern: string;
  /** What Londa must say about it. */
  expect: SendBreach | null;
  why: string;
}

interface Plant {
  pattern: string;
  /** Days before the last day of data, and the local time. */
  back: number;
  hour: number;
  minute: number;
  campaign: string;
  purpose: SendPurpose | null;
  expect: SendBreach | null;
  why: string;
}

const PLANTS: readonly Plant[] = [
  {
    pattern: "keep_no_consent", back: 6, hour: 10, minute: 0, campaign: "Win-back free bet", purpose: "marketing", expect: "no_consent",
    why: "A marketing message to a player with no marketing opt-in.",
  },
  {
    pattern: "keep_no_consent", back: 6, hour: 11, minute: 0, campaign: "Password changed", purpose: "service", expect: null,
    why: "A service message. It needs no marketing opt-in.",
  },
  {
    pattern: "keep_new_stalled", back: 19, hour: 10, minute: 2, campaign: "Welcome offer", purpose: null, expect: "no_consent",
    why: "Sent three minutes before the player opted in. No purpose in the file, so it is read as marketing.",
  },
  {
    pattern: "locked_self_excluded", back: 22, hour: 9, minute: 0, campaign: "Weekend boost", purpose: "marketing", expect: null,
    why: "Sent two days before the player asked to be excluded.",
  },
  {
    pattern: "locked_self_excluded", back: 6, hour: 9, minute: 30, campaign: "Win-back free bet", purpose: "marketing", expect: "self_excluded",
    why: "Sent fourteen days into a six-month self-exclusion.",
  },
  {
    pattern: "exclusion_applied_late", back: 12, hour: 23, minute: 0, campaign: "Late-night jackpot", purpose: "marketing", expect: "self_excluded",
    why: "Sent after the player asked to be excluded and before the exclusion was applied the next morning.",
  },
  {
    pattern: "quiet_after_harm", back: 10, hour: 12, minute: 0, campaign: "We miss you", purpose: "marketing", expect: "locked",
    why: "Sent while the player was locked for harm at Concern.",
  },
  {
    pattern: "protect_deposits_climbing", back: 3, hour: 12, minute: 0, campaign: "Midweek boost", purpose: "marketing", expect: null,
    why: "Sent before the week the lock was placed for began.",
  },
];

/** Fridays before the last day of data that each had a campaign: four weeks of them. */
const CAMPAIGN_BACKS = [23, 16, 9, 2] as const;
const NAMES = ["Friday free bet", "Weekend boost", "Big match odds", "Jackpot weekend"] as const;

export function writeSends(sink: Sink, players: readonly PlayerRow[], end: LocalDay, seed: number): PlantedSend[] {
  const rng = makeRng(mix(seed, 7_007));
  let n = 0;
  const nextId = () => `S-${String(++n).padStart(6, "0")}`;

  CAMPAIGN_BACKS.forEach((back, i) => {
    const day = end - back;
    const campaign = `${NAMES[i % NAMES.length]}, ${formatDayShort(day)}`;
    for (const p of players) {
      if (p.player_code >= "P-90000") continue; // Planted players get only their planted messages.
      const sentAt = atLocal(day, 17, rng.int(0, 59));
      // The sending tool asked for consent and checked exclusions and breaks. It knows nothing of Londa's locks.
      if (!p.marketing_opt_in || p.opt_in_at === null || p.opt_in_at > sentAt) continue;
      if (p.self_excluded || p.break_until !== null || p.status !== "active") continue;
      if (!rng.chance(0.3)) continue;
      const channel: SendChannel = p.opt_in_channel === "none" ? "sms" : p.opt_in_channel;
      sink.send({ send_id: nextId(), player_code: p.player_code, sent_at: sentAt, channel, campaign, purpose: "marketing" });
    }
  });

  return PLANTS.map((plant) => {
    const code = plantedCodeOf(plant.pattern);
    const sendId = nextId();
    sink.send({
      send_id: sendId, player_code: code, sent_at: atLocal(end - plant.back, plant.hour, plant.minute),
      channel: "sms", campaign: plant.campaign, purpose: plant.purpose,
    });
    return { sendId, code, pattern: plant.pattern, expect: plant.expect, why: plant.why };
  });
}
