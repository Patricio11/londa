// The pilot (ROADMAP.md Phase 13), in words and arithmetic. Pure, so it can be tested without a
// database: what a verdict is, how right a signal has been judged to be, the steps of a pilot and
// where each stands, and the report that is written at its end.
//
// Every number here is a count. Nothing in this file, or in what the platform owner reads from
// it, names a player.

import { formatCount } from "@/lib/format";

// ---- Verdicts ----------------------------------------------------------------------------------

/** A protection officer's judgement of one Protect flag. */
export const VERDICTS = ["right", "noise", "unsure"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = { right: "Right", noise: "Noise", unsure: "Not sure" };
export const VERDICT_MEANS: Record<Verdict, string> = {
  right: "The flag is about something real: this player was worth looking at.",
  noise: "Nothing was wrong. The flag should not have been raised.",
  unsure: "It cannot be told from what is known. Counted, and left out of how right the signal is.",
};

export function isVerdict(value: unknown): value is Verdict {
  return (VERDICTS as readonly string[]).includes(value as string);
}

/** One signal's flags under one version of the rules, and how they were judged. */
export interface Tally {
  signalId: string;
  version: number;
  flagged: number;
  right: number;
  noise: number;
  unsure: number;
}

/** Under this many flags judged right or noise, a signal gets no percentage. */
export const MIN_JUDGED = 20;

export type Share = { kind: "share"; pct: number } | { kind: "too_few" } | { kind: "none" };

/** How right a signal was judged to be: right out of right and noise. "Not sure" is left out. */
export function shareRight(t: Pick<Tally, "right" | "noise">, min: number = MIN_JUDGED): Share {
  const decided = t.right + t.noise;
  if (decided === 0) return { kind: "none" };
  if (decided < min) return { kind: "too_few" };
  return { kind: "share", pct: Math.round((t.right / decided) * 1000) / 10 };
}

export function shareWords(share: Share): string {
  return share.kind === "share" ? `${share.pct.toFixed(1)}%` : share.kind === "too_few" ? "too few to say" : "none judged";
}

/** Tallies added together: every version of one signal, or every signal. */
export function addTallies(rows: readonly Tally[], signalId = "all", version = 0): Tally {
  const out: Tally = { signalId, version, flagged: 0, right: 0, noise: 0, unsure: 0 };
  for (const r of rows) {
    out.flagged += r.flagged;
    out.right += r.right;
    out.noise += r.noise;
    out.unsure += r.unsure;
  }
  return out;
}

/** One line a signal, every version added together, in the order the signals are given. */
export function bySignal(rows: readonly Tally[], order: readonly string[]): Tally[] {
  const ids = [...new Set(rows.map((r) => r.signalId))].sort((a, b) => {
    const [x, y] = [order.indexOf(a), order.indexOf(b)];
    return (x < 0 ? 999 : x) - (y < 0 ? 999 : y) || a.localeCompare(b);
  });
  return ids.map((id) => addTallies(rows.filter((r) => r.signalId === id), id));
}

export const judgedOf = (t: Tally): number => t.right + t.noise + t.unsure;

// ---- What "kept" means -------------------------------------------------------------------------

/** The days that can be agreed: a Keep player is kept when they bet again within this many days of the week's Monday. */
export const KEPT_DAYS = [7, 14, 21, 30] as const;
export const DEFAULT_KEPT_DAYS = 14;

// ---- The counts the platform owner reads -------------------------------------------------------

export interface SavedMapping {
  kind: string;
  mapping: Record<string, string | null>;
  reading: Record<string, unknown> | null;
  updatedAt: string;
}

export interface PilotFigures {
  imports: { committed: number; first: string | null; newest: string | null; kinds: string[] };
  /** The column names of the operator's files, as matched. Column names only: no row of any file. */
  mappings: SavedMapping[];
  weeks: { scored: number; first: string | null; newest: string | null };
  rules: { version: number };
  judged: { tallies: Tally[]; weeks: number };
  keep: {
    days: number;
    /** Scored weeks whose days are all inside the data, and how many of those had anyone in the comparison group. */
    complete: number;
    withComparison: number;
    open: { players: number; betAgain: number; contacted: number };
    comparison: { players: number; betAgain: number };
  };
  protect: { players: number; actedOn: number; onTime: number; late: number; missed: number; actions: number };
  packs: { made: number; signed: number };
  lists: { built: number; exported: number };
}

export const NO_FIGURES: PilotFigures = {
  imports: { committed: 0, first: null, newest: null, kinds: [] },
  mappings: [],
  weeks: { scored: 0, first: null, newest: null },
  rules: { version: 1 },
  judged: { tallies: [], weeks: 0 },
  keep: { days: DEFAULT_KEPT_DAYS, complete: 0, withComparison: 0, open: { players: 0, betAgain: 0, contacted: 0 }, comparison: { players: 0, betAgain: 0 } },
  protect: { players: 0, actedOn: 0, onTime: 0, late: 0, missed: 0, actions: 0 },
  packs: { made: 0, signed: 0 },
  lists: { built: 0, exported: 0 },
};

// ---- The steps of a pilot ----------------------------------------------------------------------

export interface PilotRecord {
  dpaSignedOn: string | null;
  dpaSignedBy: string | null;
  dpaForLonda: string | null;
  dpaKeptAt: string | null;
  boardAsks: string | null;
  hoursSaved: string | null;
  wouldPay: string | null;
  decision: "yes" | "no" | null;
  decisionNote: string | null;
  decisionOn: string | null;
}

export const NO_RECORD: PilotRecord = {
  dpaSignedOn: null, dpaSignedBy: null, dpaForLonda: null, dpaKeptAt: null, boardAsks: null, hoursSaved: null, wouldPay: null, decision: null, decisionNote: null, decisionOn: null,
};

export type StepState = "done" | "under_way" | "waiting";
export const STEP_STATE_LABEL: Record<StepState, string> = { done: "Done", under_way: "Under way", waiting: "Not yet" };

export interface Step {
  id: string;
  title: string;
  state: StepState;
  /** What is there, and what is still wanted. */
  words: string;
}

/** The weeks the roadmap asks for: verdicts for three, the comparison group for six, and two monthly packs. */
export const VERDICT_WEEKS = 3;
export const COMPARISON_WEEKS = 6;
export const PACKS_WANTED = 2;

export interface PilotFacts {
  licenceChecked: boolean;
  pilotStarted: boolean;
  sourcePlatform: string | null;
  templatesKept: number;
  noContactConfirmedBy: string | null;
  keptAgreed: boolean;
  keptDays: number;
  /** Languages other than English that are in use, out of those waiting. */
  languagesInUse: number;
  languagesWanted: number;
}

const n = formatCount;
const weeksWord = (count: number) => `${n(count)} ${count === 1 ? "week" : "weeks"}`;

/** The roadmap's nine steps, each with where it stands. Derived from what is on record: nothing is ticked by hand. */
export function pilotSteps(facts: PilotFacts, record: PilotRecord, f: PilotFigures): Step[] {
  const step = (id: string, title: string, done: boolean, started: boolean, words: string): Step => ({ id, title, state: done ? "done" : started ? "under_way" : "waiting", words });
  const judged = addTallies(f.judged.tallies);
  const judgedCount = judgedOf(judged);
  const dpa = Boolean(record.dpaSignedOn);
  const answered = [record.hoursSaved, record.wouldPay].filter(Boolean).length;
  return [
    step(
      "onboard", "Onboard the operator: licence, agreement, pilot", facts.licenceChecked && dpa && facts.pilotStarted, facts.licenceChecked || dpa || facts.pilotStarted,
      [
        facts.licenceChecked ? "The licence is checked." : "The licence is not checked yet.",
        dpa ? `The data processing agreement was signed on ${record.dpaSignedOn}.` : "The data processing agreement is not recorded as signed.",
        facts.pilotStarted ? "The pilot is started." : "The pilot is not started.",
      ].join(" "),
    ),
    step(
      "mapping", "Their files matched, and the mapping kept as a template", f.mappings.length > 0 && Boolean(facts.sourcePlatform) && facts.templatesKept > 0, f.mappings.length > 0 || Boolean(facts.sourcePlatform),
      [
        f.mappings.length === 0 ? "No file of theirs has been matched yet." : `${n(f.mappings.length)} ${f.mappings.length === 1 ? "kind of file is" : "kinds of file are"} matched.`,
        facts.sourcePlatform ? `The files come from ${facts.sourcePlatform}.` : "Nobody has said which platform the files come from.",
        facts.templatesKept > 0 ? `${n(facts.templatesKept)} kept as a template.` : "None is kept as a template yet.",
      ].join(" "),
    ),
    step(
      "no_contact", "They confirm their files hold no personal contact detail", Boolean(facts.noContactConfirmedBy), false,
      facts.noContactConfirmedBy ? `Confirmed by ${facts.noContactConfirmedBy}.` : "Their admin confirms this on Imports, looking at the columns of their own files.",
    ),
    step(
      "verdicts", "The Protect list judged, flag by flag", f.judged.weeks >= VERDICT_WEEKS, f.weeks.scored > 0,
      f.weeks.scored === 0
        ? "No week has been scored yet."
        : `${n(judgedCount)} of ${n(judged.flagged)} flags judged, in ${weeksWord(f.judged.weeks)} of the ${VERDICT_WEEKS} wanted. ${n(judged.right)} right, ${n(judged.noise)} noise, ${n(judged.unsure)} not sure.`,
    ),
    step(
      "tuned", "Thresholds tuned from the verdicts", f.rules.version > 1 && f.judged.weeks >= VERDICT_WEEKS, f.rules.version > 1,
      f.rules.version > 1 ? `The rules are at version ${f.rules.version}.` : "The rules are still at version 1, the defaults shipped with Londa.",
    ),
    step(
      "kept", "What \"kept\" means agreed, and the comparison group run", facts.keptAgreed && f.keep.withComparison >= COMPARISON_WEEKS, facts.keptAgreed || f.keep.withComparison > 0,
      [
        facts.keptAgreed ? `Agreed: a player is kept when they bet again within ${facts.keptDays} days.` : `Not agreed yet. Until it is, Londa counts a bet within ${facts.keptDays} days.`,
        `${weeksWord(f.keep.withComparison)} with a comparison group ${f.keep.withComparison === 1 ? "is" : "are"} complete, of the ${COMPARISON_WEEKS} wanted.`,
      ].join(" "),
    ),
    step(
      "packs", "Two monthly packs, and what their board would want", f.packs.signed >= PACKS_WANTED && Boolean(record.boardAsks), f.packs.made > 0 || Boolean(record.boardAsks),
      [
        `${n(f.packs.made)} ${f.packs.made === 1 ? "pack" : "packs"} made, ${n(f.packs.signed)} signed, of the ${PACKS_WANTED} wanted.`,
        record.boardAsks ? "What their board would want is written down." : "What their board would want is not written down yet.",
      ].join(" "),
    ),
    step(
      "languages", "Message drafts in four more languages", facts.languagesWanted > 0 && facts.languagesInUse >= facts.languagesWanted, facts.languagesInUse > 0,
      `${n(facts.languagesInUse)} of ${n(facts.languagesWanted)} in use. A language is in use once its wording is typed in and a first-language reviewer is named.`,
    ),
    step(
      "report", "The report, and their yes or no to paying", record.decision !== null && answered === 2, answered > 0 || record.decision !== null,
      [
        answered === 2 ? "Hours saved and what they would pay are written down." : "Hours saved and what they would pay are asked of them and written down here.",
        record.decision === null ? "They have not said yes or no yet." : `They said ${record.decision} on ${record.decisionOn ?? "a day not recorded"}.`,
      ].join(" "),
    ),
  ];
}

// ---- The report --------------------------------------------------------------------------------

export interface ReportInput {
  operator: { name: string; licenceNumber: string | null; licensingBoard: string | null; isSample: boolean };
  pilot: { startedOn: string | null; endsOn: string | null; days: number | null };
  facts: PilotFacts;
  record: PilotRecord;
  figures: PilotFigures;
  countedAt: string | null;
  signalNames: Record<string, string>;
  signalOrder: readonly string[];
  madeOn: string;
  madeBy: string;
}

const pct = (part: number, of: number): string => (of === 0 ? "none to count" : `${((part / of) * 100).toFixed(1)}%`);
const said = (v: string | null): string => (v && v.trim() ? v.trim() : "Not recorded.");

/**
 * The pilot report as a Markdown file (docs/completed/PILOT_REPORT.md): flag accuracy as the
 * operator's officer judged it, the retention result with its counts, hours saved, what they
 * would pay. Counts and the operator's own answers. No player is named and no code appears.
 */
export function pilotReport(i: ReportInput): string {
  const f = i.figures;
  const signals = bySignal(f.judged.tallies, i.signalOrder);
  const all = addTallies(f.judged.tallies);
  const open = f.keep.open;
  const comparison = f.keep.comparison;
  const enough = open.players >= MIN_JUDGED && comparison.players >= MIN_JUDGED;
  const lines: string[] = [
    `# Pilot report: ${i.operator.name}`,
    "",
    ...(i.operator.isSample ? ["**SAMPLE DATA. This operator is generated. Nothing here is a real result.**", ""] : []),
    `Made on ${i.madeOn} by ${i.madeBy}, from the counts Londa took on ${i.countedAt ?? "no day yet"}.`,
    "Every figure is a count. No player is named.",
    "",
    "## 1. The operator and the pilot",
    "",
    `- Licence: ${i.operator.licenceNumber ?? "not recorded"}, ${i.operator.licensingBoard ?? "board not recorded"}. ${i.facts.licenceChecked ? "Checked." : "Not checked."}`,
    `- Data processing agreement: ${i.record.dpaSignedOn ? `signed on ${i.record.dpaSignedOn} by ${said(i.record.dpaSignedBy).replace(/\.$/, "")} for the operator and ${said(i.record.dpaForLonda).replace(/\.$/, "")} for Londa. Kept at: ${said(i.record.dpaKeptAt)}` : "not recorded as signed."}`,
    `- Pilot: ${i.pilot.startedOn ? `from ${i.pilot.startedOn} to ${i.pilot.endsOn ?? "no end set"}${i.pilot.days ? `, ${i.pilot.days} days` : ""}.` : "not started."}`,
    `- Files: from ${i.facts.sourcePlatform ?? "a platform nobody has named"}. ${n(f.imports.committed)} files imported${f.imports.first ? `, the first on ${f.imports.first}` : ""}. Kinds: ${f.imports.kinds.join(", ") || "none"}.`,
    `- No personal contact detail: ${i.facts.noContactConfirmedBy ? `confirmed by ${i.facts.noContactConfirmedBy}.` : "not confirmed by the operator."}`,
    `- Weeks scored: ${n(f.weeks.scored)}${f.weeks.first ? `, ${f.weeks.first} to ${f.weeks.newest}` : ""}. Rules at version ${f.rules.version}.`,
    "",
    "## 2. Flag accuracy, as judged by their protection officer",
    "",
    all.flagged === 0
      ? "No Protect flag was raised."
      : `${n(judgedOf(all))} of ${n(all.flagged)} Protect flags were judged, across ${weeksWord(f.judged.weeks)}: ${n(all.right)} right, ${n(all.noise)} noise, ${n(all.unsure)} not sure. Of those judged right or noise, ${pct(all.right, all.right + all.noise)} were right.`,
    "",
    ...(signals.length === 0
      ? []
      : [
          "| Signal | Flagged | Judged | Right | Noise | Not sure | Right, of right and noise |",
          "|---|---:|---:|---:|---:|---:|---|",
          ...signals.map((t) => `| ${t.signalId} ${i.signalNames[t.signalId] ?? ""} | ${n(t.flagged)} | ${n(judgedOf(t))} | ${n(t.right)} | ${n(t.noise)} | ${n(t.unsure)} | ${shareWords(shareRight(t))} |`),
          "",
          `A signal with fewer than ${MIN_JUDGED} flags judged right or noise carries no percentage.`,
          "",
        ]),
    "## 3. Retention result",
    "",
    `Kept means: a player on the Keep list placed a bet within ${f.keep.days} days of that week's Monday.${i.facts.keptAgreed ? " Agreed with the operator." : " Not yet agreed with the operator."}`,
    "",
    f.keep.complete === 0
      ? "No week is complete yet, so there is no result."
      : [
          `Across ${weeksWord(f.keep.complete)} that are complete (${n(f.keep.withComparison)} with a comparison group):`,
          "",
          `- Open to contact: ${n(open.betAgain)} of ${n(open.players)} bet again (${pct(open.betAgain, open.players)}). ${n(open.contacted)} were contacted.`,
          `- Comparison group, not contacted: ${n(comparison.betAgain)} of ${n(comparison.players)} bet again (${pct(comparison.betAgain, comparison.players)}).`,
          "",
          enough
            ? "The difference between the two is the result. Whether it could be chance is on the operator's own Results screen, which is where this claim should be checked before it is repeated."
            : `One of the groups has fewer than ${MIN_JUDGED} players, which is too few to say anything from.`,
        ].join("\n"),
    "",
    "## 4. Protection work",
    "",
    `${n(f.protect.players)} players were on Protect across the scored weeks (a player on it in two weeks is counted in each). ${n(f.protect.actedOn)} were acted on: ${n(f.protect.onTime)} by the deadline, ${n(f.protect.late)} late. ${n(f.protect.missed)} passed the deadline with no action. ${n(f.protect.actions)} actions were recorded in all.`,
    "",
    `Monthly packs: ${n(f.packs.made)} made, ${n(f.packs.signed)} signed. Promo lists: ${n(f.lists.built)} built, ${n(f.lists.exported)} exported.`,
    "",
    "## 5. What their board would want that is missing",
    "",
    said(i.record.boardAsks),
    "",
    "## 6. Hours it saved",
    "",
    said(i.record.hoursSaved),
    "",
    "## 7. What they would pay",
    "",
    said(i.record.wouldPay),
    "",
    "## 8. Yes or no to paying",
    "",
    i.record.decision === null ? "They have not said yet." : `**${i.record.decision === "yes" ? "Yes" : "No"}**, on ${i.record.decisionOn ?? "a day not recorded"}. ${i.record.decisionNote ?? ""}`.trim(),
    "",
    "## 9. Where the pilot stands",
    "",
    ...pilotSteps(i.facts, i.record, f).map((s) => `- **${STEP_STATE_LABEL[s.state]}.** ${s.title}. ${s.words}`),
    "",
  ];
  return lines.join("\n");
}

/** A platform's name brought to one spelling: "Bet Tech " and "bettech" are the same platform. */
export function platformKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}
