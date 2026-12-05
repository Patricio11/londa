// Everything the platform owner's pilot page and the report show about one operator: what is on
// record, the counts as last taken, and where each step stands. Counts and the operator's own
// answers. No player is read.

import type { orgs } from "@/db/schema";
import { getStanding } from "@/lib/billing/store";
import { lastDayOf, type Standing } from "@/lib/billing/words";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { PROTECT_SIGNALS } from "@/lib/engine/types";
import { formatDateTime } from "@/lib/format";
import { listTemplates, type Template } from "@/lib/import/templates";
import { loadLanguages } from "@/lib/messages/store";
import type { LanguageState } from "@/lib/messages/templates";
import { getPilotFigures } from "@/lib/pilot/figures";
import { getPilotRecord } from "@/lib/pilot/store";
import { type PilotFacts, type PilotFigures, type PilotRecord, pilotReport, pilotSteps, platformKey, type Step } from "@/lib/pilot/words";
import { isoOfDay, localDayOf } from "@/lib/week";

type Operator = typeof orgs.$inferSelect;

export interface Pilot {
  standing: Standing | null;
  record: PilotRecord & { updatedAt: Date | null; updatedBy: string | null };
  figures: PilotFigures;
  countedAt: Date | null;
  facts: PilotFacts;
  steps: Step[];
  /** The templates kept for the platform this operator's files come from. */
  templates: Template[];
  languages: LanguageState[];
}

export async function loadPilot(op: Operator, shared?: { templates: Template[]; languages: LanguageState[] }): Promise<Pilot> {
  const [standing, record, counted, templates, languages] = await Promise.all([
    getStanding(op.id), getPilotRecord(op.id), getPilotFigures(op.id), shared?.templates ?? listTemplates(), shared?.languages ?? loadLanguages(),
  ]);
  const key = op.sourcePlatform ? platformKey(op.sourcePlatform) : "";
  const mine = key ? templates.filter((t) => platformKey(t.platformName) === key) : [];
  const others = languages.filter((l) => l.id !== "en");
  const facts: PilotFacts = {
    licenceChecked: Boolean(op.licenceCheckedAt),
    pilotStarted: Boolean(standing?.pilotStartedAt),
    sourcePlatform: op.sourcePlatform,
    templatesKept: mine.length,
    noContactConfirmedBy: op.noContactConfirmedAt ? `${op.noContactConfirmedBy ?? "its admin"} on ${isoOfDay(localDayOf(op.noContactConfirmedAt))}` : null,
    keptAgreed: Boolean(op.keptAgreedAt),
    keptDays: op.keptDays,
    languagesInUse: others.filter((l) => l.inUse).length,
    languagesWanted: others.length,
  };
  return { standing, record, figures: counted.figures, countedAt: counted.countedAt, facts, steps: pilotSteps(facts, record, counted.figures), templates: mine, languages };
}

/** The report as a Markdown file, from what loadPilot read. */
export function reportOf(op: Operator, pilot: Pilot, now: Date, by: string): string {
  const s = pilot.standing;
  const started = s?.pilotStartedAt ? localDayOf(s.pilotStartedAt) : null;
  const ends = s?.pilotEndsAt ? lastDayOf(s.pilotEndsAt) : null;
  return pilotReport({
    operator: { name: op.name, licenceNumber: op.licenceNumber, licensingBoard: op.licensingBoard, isSample: op.isSample },
    pilot: { startedOn: started === null ? null : isoOfDay(started), endsOn: ends === null ? null : isoOfDay(ends), days: started !== null && ends !== null ? ends - started + 1 : null },
    facts: pilot.facts,
    record: pilot.record,
    figures: pilot.figures,
    countedAt: pilot.countedAt ? formatDateTime(pilot.countedAt) : null,
    signalNames: SIGNAL_NAME,
    signalOrder: PROTECT_SIGNALS,
    madeOn: isoOfDay(localDayOf(now)),
    madeBy: by,
  });
}
