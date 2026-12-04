// Column matching. An operator's export rarely uses our names, so each field is matched to the
// file's column once, and the answer is saved for next week.

import { type FieldSpec, FIELDS, FILE_KINDS, type FileKind, type Mapping } from "@/lib/import/kinds";
import type { ColumnProfile, FileProfile } from "@/lib/import/profile";
import { matchWord, wordListFor } from "@/lib/import/read";

export function normalise(header: string): string {
  return header
    .replace(/^﻿/, "")
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// ---- Matching by meaning (Phase 10A.7) ----

/** Words operators use, brought to one word each, so "customer_ref" and "player_code" mean the same. */
const MEANS: Record<string, string> = {
  customer: "player", client: "player", punter: "player", member: "player", user: "player", usr: "player", cust: "player",
  account: "player", acct: "player", acc: "player", bettor: "player", gambler: "player", players: "player",
  id: "id", ids: "id", code: "id", ref: "id", reference: "id", number: "id", no: "id", num: "id", nbr: "id", key: "id", uid: "id", guid: "id", identifier: "id",
  amount: "amount", amt: "amount", value: "amount", sum: "amount", total: "amount", val: "amount",
  stake: "stake", stakes: "stake", staked: "stake", wager: "stake", wagers: "stake", wagered: "stake", turnover: "stake", bet_amount: "stake", betamount: "stake",
  won: "won", win: "won", wins: "won", winnings: "won", payout: "won", payouts: "won", return: "won", returns: "won", returned: "won", paid: "won", payoff: "won",
  date: "at", time: "at", datetime: "at", timestamp: "at", ts: "at", dt: "at", at: "at", on: "at", when: "at", stamp: "at", tstamp: "at",
  start: "start", started: "start", begin: "start", began: "start", opened: "start", startdate: "start", starttime: "start",
  end: "end", ends: "end", ended: "end", ending: "end", expiry: "end", expires: "end", finish: "end", finished: "end", closed: "end", stop: "end", stopped: "end", enddate: "end", endtime: "end",
  request: "requested", requested: "requested", req: "requested", requests: "requested",
  grant: "granted", granted: "granted", awarded: "granted", award: "granted", issued: "granted", given: "granted", credited: "granted",
  complete: "completed", completed: "completed", completion: "completed", processed: "completed", done: "completed",
  settle: "settled", settled: "settled", settlement: "settled", resulted: "settled",
  place: "placed", placed: "placed",
  register: "registered", registered: "registered", registration: "registered", reg: "registered", signup: "registered", signed: "registered", joined: "registered",
  round: "round", rounds: "round", spin: "round", spins: "round", hand: "round", hands: "round", plays: "round",
  session: "session", sessions: "session", sess: "session",
  game: "game", games: "game", gm: "game",
  title: "name", name: "name",
  product: "product", products: "product", vertical: "product", category: "product", cat: "product", prod: "product", segment: "product",
  method: "method", payment: "method", mop: "method", pm: "method",
  status: "status", state: "status", result: "status", outcome: "status",
  bonus: "bonus", bonuses: "bonus",
  exclusion: "exclusion", excluded: "exclusion", excl: "exclusion", selfexclusion: "exclusion", exclude: "exclusion",
  withdrawal: "withdrawal", withdrawals: "withdrawal", withdraw: "withdrawal", wd: "withdrawal", wdr: "withdrawal", cashout: "withdrawal",
  deposit: "deposit", deposits: "deposit", dep: "deposit", deposited: "deposit",
  opt: "consent", optin: "consent", consent: "consent", marketing: "consent", subscribed: "consent", subscription: "consent",
  limit: "limit", limits: "limit", lim: "limit",
  daily: "daily", day: "daily", monthly: "monthly", month: "monthly",
  max: "max", maximum: "max", highest: "max", largest: "max", biggest: "max", top: "max",
  bet: "bet", bets: "bet", ticket: "bet", slip: "bet",
  league: "league", competition: "league", tournament: "league", draw: "league", meeting: "league", market: "league", event: "league",
  provider: "provider", studio: "provider", supplier: "provider", vendor: "provider",
  message: "message", msg: "message", sms: "message", sent: "sent", send: "sent", delivered: "sent",
  campaign: "campaign", journey: "campaign",
  channel: "channel", medium: "channel",
  cents: "", cent: "", rand: "", rands: "", zar: "", in: "", the: "", of: "", flag: "", yn: "", ind: "", indicator: "", is: "", utc: "", local: "", sast: "",
};

/** "playerid" and "betdate": a word glued to a common ending is split. */
const ENDINGS = ["id", "code", "ref", "date", "time", "at", "amount", "status", "type", "no", "number", "name"];

/** A word is known when it is in MEANS or is one of the meanings: "player" as well as "customer". */
const KNOWN = new Set([...Object.keys(MEANS), ...Object.values(MEANS).filter(Boolean)]);

export function meaningOf(header: string): string[] {
  const out = new Set<string>();
  for (const raw of normalise(header).split("_").filter(Boolean)) {
    let parts = [raw];
    if (!(raw in MEANS)) {
      const ending = ENDINGS.find((e) => raw.endsWith(e) && raw.length > e.length + 1 && KNOWN.has(raw.slice(0, -e.length)));
      if (ending) parts = [raw.slice(0, -ending.length), ending];
    }
    for (const p of parts) {
      const m = p in MEANS ? MEANS[p]! : p;
      if (m) out.add(m);
    }
  }
  return [...out];
}

function jaccard(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const sb = new Set(b);
  const both = a.filter((x) => sb.has(x)).length;
  return both / new Set([...a, ...b]).size;
}

/** How well a column's name says it holds this field, from 0 to 1. */
export function nameScore(field: FieldSpec, header: string): number {
  const n = normalise(header);
  if (n === field.name || (field.aka ?? []).includes(n)) return 1;
  const tokens = meaningOf(header);
  let best = 0;
  for (const phrase of [field.name, ...(field.aka ?? []), field.label]) best = Math.max(best, jaccard(tokens, meaningOf(phrase)));
  return best;
}

/** How well a column's values fit the field's type, from 0 to 1. Null when nothing is known of the values. */
export function valueFit(kind: FileKind, field: FieldSpec, column: ColumnProfile | undefined): number | null {
  if (!column || column.filled === 0) return null;
  switch (field.type) {
    case "time":
      return column.time?.share ?? 0;
    case "cents":
      return column.numberShare;
    case "count":
      return column.integerShare;
    case "bool":
      return column.boolShare;
    case "enum": {
      if (!column.distinct) return 0.2;
      const words = wordListFor(kind, field.name);
      const known = column.distinct.filter((v) => matchWord(v, field.values ?? [], words) !== null).length;
      return column.distinct.length === 0 ? 0 : known / column.distinct.length;
    }
    case "text":
      // An id or a name is not a time or a yes-or-no.
      return column.time && column.time.share > 0.9 ? 0.2 : 1;
  }
}

/** Below this a column is not offered for a field on its own. */
const ENOUGH = 0.4;

/**
 * A mapping for these headers. A saved mapping is used where its column still exists in the
 * file. Everything else is matched by meaning: the words in the column's name, and, when the
 * file has been read, whether its values fit the field. The best pairs are taken first.
 */
export function suggestMapping(headers: readonly string[], kind: FileKind, saved?: Mapping | null, profile?: FileProfile | null): Mapping {
  const taken = new Set<string>();
  const mapping: Mapping = {};
  for (const field of FIELDS[kind]) {
    const fromSaved = saved?.[field.name];
    if (fromSaved && headers.includes(fromSaved) && !taken.has(fromSaved)) {
      mapping[field.name] = fromSaved;
      taken.add(fromSaved);
    }
  }
  const pairs: Array<{ field: string; header: string; score: number }> = [];
  for (const field of FIELDS[kind]) {
    if (mapping[field.name]) continue;
    for (const header of headers) {
      if (taken.has(header)) continue;
      const name = nameScore(field, header);
      if (name === 0) continue;
      const fit = valueFit(kind, field, profile?.columns[header]);
      if (fit !== null && field.type !== "text" && fit < 0.5) continue;
      const score = fit === null ? name : name * 0.75 + fit * 0.25;
      if (score >= ENOUGH) pairs.push({ field: field.name, header, score: score + (name === 1 ? 1 : 0) });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.header.localeCompare(b.header));
  for (const p of pairs) {
    if (mapping[p.field] || taken.has(p.header)) continue;
    mapping[p.field] = p.header;
    taken.add(p.header);
  }
  for (const field of FIELDS[kind]) mapping[field.name] ??= null;
  return mapping;
}

/** Required fields with no column. An import cannot be checked until this is empty. */
export function missingRequired(kind: FileKind, mapping: Mapping): string[] {
  return FIELDS[kind].filter((f) => f.required && !mapping[f.name]).map((f) => f.label);
}

/** True when the saved mapping alone covers every required field of this file: week two. */
export function savedMappingFits(headers: readonly string[], kind: FileKind, saved: Mapping | null | undefined): boolean {
  if (!saved) return false;
  return FIELDS[kind].every((f) => {
    const column = saved[f.name];
    return column ? headers.includes(column) : !f.required;
  });
}

/** Which kind of file this looks like, from its name and then from its columns. */
export function detectKind(fileName: string, headers: readonly string[]): FileKind | null {
  const base = fileName.toLowerCase();
  const byName: Array<[RegExp, FileKind]> = [
    [/player|customer|account/, "players"],
    [/deposit/, "deposits"],
    [/withdraw/, "withdrawals"],
    [/session/, "sessions"],
    [/game|catalog/, "games"],
    [/bet|wager|ticket/, "bets"],
    [/bonus/, "bonuses"],
    [/limit/, "limits"],
    [/send|sent|message|campaign/, "sends"],
  ];
  for (const [pattern, kind] of byName) if (pattern.test(base)) return kind;

  let best: FileKind | null = null;
  let bestScore = 0;
  for (const kind of FILE_KINDS) {
    const mapping = suggestMapping(headers, kind);
    if (missingRequired(kind, mapping).length > 0) continue;
    const score = Object.values(mapping).filter(Boolean).length / FIELDS[kind].length;
    if (score > bestScore) {
      best = kind;
      bestScore = score;
    }
  }
  return best;
}
