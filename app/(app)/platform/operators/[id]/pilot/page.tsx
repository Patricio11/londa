import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AgreementButton, AnswersForm, CountButton, DecisionButton, KeepTemplateButton, KeptButton } from "@/components/admin/PilotControls";
import { buttonClass } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { standingWords } from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { PROTECT_SIGNALS, type SignalId } from "@/lib/engine/types";
import { formatCount, formatDateTime } from "@/lib/format";
import { isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { loadPilot } from "@/lib/pilot/load";
import { addTallies, bySignal, judgedOf, KEPT_DAYS, MIN_JUDGED, shareRight, shareWords, STEP_STATE_LABEL } from "@/lib/pilot/words";
import { getOperator } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";
import { rateOf, rateWords } from "@/lib/results/compare";
import { isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Pilot" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

function Row({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid gap-2 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[200px_minmax(0,1fr)_auto] rail:items-start rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="min-w-0">{children}</dd>
      {action ? <dd>{action}</dd> : null}
    </div>
  );
}

export default async function OperatorPilotPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await platformPage("platform.operators", "Pilots");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const op = await getOperator((await params).id);
  if (!op) {
    return (
      <BlockedState title="No such operator" action={<Link href="/platform/pilots" className="text-blue underline underline-offset-2">All pilots</Link>}>
        Nothing on Londa has that address.
      </BlockedState>
    );
  }
  const now = getClock().now();
  const today = isoOfDay(localDayOf(now));
  const pilot = await loadPilot(op);
  const { record, figures: f, facts } = pilot;
  const closed = op.status === "closed";
  const signals = bySignal(f.judged.tallies, PROTECT_SIGNALS);
  const all = addTallies(f.judged.tallies);
  const done = pilot.steps.filter((s) => s.state === "done").length;
  const openRate = rateOf(f.keep.open);
  const comparisonRate = rateOf(f.keep.comparison);

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="flex flex-wrap gap-x-4 text-[13px]">
          <Link href="/platform/pilots" className="text-blue underline underline-offset-2">All pilots</Link>
          <Link href={`/platform/operators/${op.id}`} className="text-blue underline underline-offset-2">{op.name}&apos;s page</Link>
        </span>
        <h2 className="text-[22px] font-semibold tracking-[-0.01em]" data-testid="pilot-operator">The pilot at {op.name}</h2>
        <p className="text-ink-2" data-testid="pilot-standing">{standingWords(pilot.standing, now)}</p>
        <p className="max-w-[720px] text-[13px] text-ink-2">
          The pilot is started, moved and ended on {op.name}&apos;s own page, under Pilot and billing. This page is what the pilot is for: the
          steps, what was agreed, the counts, and the report at the end. Every figure is a count taken inside {op.name}&apos;s own records.
          Nobody at Londa reads a player here.
        </p>
      </div>

      <section className={PANEL} aria-label="Steps" data-testid="pilot-steps" data-done={done}>
        <div className={HEAD}>
          <h3 className="text-[15px] font-semibold">The steps: {done} of {pilot.steps.length} done</h3>
          <p className="text-[13px] text-ink-2">A step is done when what it asks for is on record. Nothing is ticked by hand.</p>
        </div>
        <ol>
          {pilot.steps.map((s, i) => (
            <li key={s.id} className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[28px_minmax(0,1fr)_110px] rail:gap-4" data-step={s.id} data-state={s.state}>
              <span className="font-mono text-[13px] text-ink-3">{i + 1}</span>
              <span className="min-w-0">
                <span className="font-medium">{s.title}</span>
                <span className="block text-[13px] text-ink-2">{s.words}</span>
              </span>
              <span className={s.state === "done" ? "text-[13px] font-semibold" : s.state === "under_way" ? "text-[13px] font-medium" : "text-[13px] text-ink-3"}>{STEP_STATE_LABEL[s.state]}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={PANEL} aria-label="What was agreed" data-testid="pilot-agreed">
        <div className={HEAD}>
          <h3 className="text-[15px] font-semibold">What was agreed</h3>
        </div>
        <dl>
          <Row
            label="Data processing agreement"
            action={closed ? null : (
              <AgreementButton
                id={op.id}
                name={op.name}
                today={today}
                held={record.dpaSignedOn ? { signedOn: record.dpaSignedOn, signedBy: record.dpaSignedBy ?? "", forLonda: record.dpaForLonda ?? "", keptAt: record.dpaKeptAt ?? "" } : undefined}
              />
            )}
          >
            {record.dpaSignedOn ? (
              <span data-testid="agreement">
                Signed on {record.dpaSignedOn}, by {record.dpaSignedBy} for {op.name} and {record.dpaForLonda} for Londa.
                <span className="block text-[13px] text-ink-2">The signed copy: {record.dpaKeptAt}</span>
              </span>
            ) : (
              <span className="font-medium" data-testid="agreement">Not recorded as signed. No real file should come in before it is.</span>
            )}
          </Row>
          <Row label={"What \"kept\" means"} action={closed ? null : <KeptButton id={op.id} name={op.name} days={op.keptDays} choices={KEPT_DAYS} agreed={facts.keptAgreed} />}>
            <span data-testid="kept-days">
              A bet within <span className="font-mono font-medium">{op.keptDays}</span> days of the week&apos;s Monday.{" "}
              {op.keptAgreedAt ? `Recorded ${formatDateTime(op.keptAgreedAt)} by ${op.keptAgreedBy}.` : "Londa's starting value: not agreed with them yet."}
              {op.keptNote ? <span className="block text-[13px] text-ink-2">{op.keptNote}</span> : null}
            </span>
          </Row>
          <Row label="Their files come from">
            <span data-testid="pilot-source">
              {op.sourcePlatform ? (
                <>
                  <span className="font-medium">{op.sourcePlatform}</span>, named by {op.sourceNamedBy}.
                </>
              ) : (
                <span className="font-medium">Not named. Their admin names it on Imports.</span>
              )}
            </span>
          </Row>
          <Row label="No personal contact detail">
            <span data-testid="pilot-no-contact">
              {op.noContactConfirmedAt ? (
                <>
                  Confirmed by {op.noContactConfirmedBy}, {formatDateTime(op.noContactConfirmedAt)}.
                  <span className="block text-[13px] text-ink-2">{op.noContactNote}</span>
                </>
              ) : (
                <span className="font-medium">Not confirmed. Their admin confirms it on Imports, looking at the columns of their own files.</span>
              )}
            </span>
          </Row>
        </dl>
      </section>

      <section className={PANEL} aria-label="Their files" data-testid="pilot-mappings">
        <div className={HEAD}>
          <h3 className="text-[15px] font-semibold">Their files, as matched</h3>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            Column names only. Keep a mapping as a template and the next operator on {op.sourcePlatform ?? "the same platform"} starts with its columns already matched.
          </p>
        </div>
        {f.mappings.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">No file of theirs is matched in the newest count.</p>
        ) : (
          <ul>
            {f.mappings.map((m) => {
              const label = isFileKind(m.kind) ? KIND_LABEL[m.kind] : m.kind;
              const columns = Object.entries(m.mapping).filter(([, header]) => header);
              const kept = pilot.templates.some((t) => t.kind === m.kind);
              return (
                <li key={m.kind} className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-mapping={m.kind} data-kept={kept ? "true" : "false"}>
                  <div className="min-w-0">
                    <span className="font-medium">{label}</span>
                    <span className="ml-2 text-[13px] text-ink-2">{kept ? `Kept as the template for ${op.sourcePlatform}` : "Not kept as a template"}</span>
                    <span className="block font-mono text-[12px] break-words text-ink-2">{columns.map(([field, header]) => `${header} is ${field}`).join(", ")}</span>
                  </div>
                  {closed || !op.sourcePlatform ? null : <KeepTemplateButton id={op.id} kind={m.kind} kindLabel={label} platform={op.sourcePlatform} kept={kept} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Counts" data-testid="pilot-figures">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">The counts</h3>
            <p className="text-[13px] text-ink-2" data-testid="counted-at">
              {pilot.countedAt ? `Taken ${formatDateTime(pilot.countedAt)}. Londa takes them again every few hours while there is a pilot.` : "Not taken yet."}
            </p>
          </div>
          {closed ? null : <CountButton id={op.id} />}
        </div>
        <dl>
          <Row label="Files and weeks">
            {formatCount(f.imports.committed)} files imported{f.imports.first ? `, the first on ${f.imports.first}` : ""}. {formatCount(f.weeks.scored)} weeks scored
            {f.weeks.first ? `, ${f.weeks.first} to ${f.weeks.newest}` : ""}. Rules at version {f.rules.version}.
          </Row>
          <Row label="Flags judged">
            <span data-testid="pilot-judged" data-judged={judgedOf(all)}>
              {formatCount(judgedOf(all))} of {formatCount(all.flagged)} Protect flags, in {f.judged.weeks === 1 ? "1 week" : `${formatCount(f.judged.weeks)} weeks`}: {formatCount(all.right)} right,{" "}
              {formatCount(all.noise)} noise, {formatCount(all.unsure)} not sure. Right, of right and noise: <span className="font-medium">{shareWords(shareRight(all))}</span>.
            </span>
          </Row>
          <Row label={`Kept, within ${f.keep.days} days`}>
            <span data-testid="pilot-kept">
              Over {f.keep.complete === 1 ? "1 complete week" : `${formatCount(f.keep.complete)} complete weeks`} ({formatCount(f.keep.withComparison)} with a comparison group): open to contact,{" "}
              {formatCount(f.keep.open.betAgain)} of {formatCount(f.keep.open.players)} bet again ({rateWords(openRate)}), {formatCount(f.keep.open.contacted)} contacted. Comparison group,{" "}
              {formatCount(f.keep.comparison.betAgain)} of {formatCount(f.keep.comparison.players)} ({rateWords(comparisonRate)}).
            </span>
            <span className="block text-[13px] text-ink-2">Whether the difference could be chance is on their own Results screen. Check it there before it is repeated.</span>
          </Row>
          <Row label="Protection work">
            {formatCount(f.protect.players)} on Protect across the weeks, {formatCount(f.protect.actedOn)} acted on ({formatCount(f.protect.onTime)} by the deadline, {formatCount(f.protect.late)} late),{" "}
            {formatCount(f.protect.missed)} past the deadline with no action. {formatCount(f.protect.actions)} actions recorded.
          </Row>
          <Row label="Packs and lists">
            {formatCount(f.packs.made)} monthly packs made, {formatCount(f.packs.signed)} signed. {formatCount(f.lists.built)} promo lists built, {formatCount(f.lists.exported)} exported.
          </Row>
        </dl>
        {signals.length > 0 ? (
          <table className="ltable border-t border-rule" data-testid="pilot-signals">
            <thead>
              <tr>
                <th scope="col">Signal</th>
                <th scope="col" className="num">Flagged</th>
                <th scope="col" className="num">Judged</th>
                <th scope="col" className="num">Right</th>
                <th scope="col" className="num">Noise</th>
                <th scope="col" className="num">Not sure</th>
                <th scope="col">Right, of right and noise</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((t) => (
                <tr key={t.signalId} data-signal={t.signalId}>
                  <td data-lead>
                    <span className="font-medium">{SIGNAL_NAME[t.signalId as SignalId] ?? t.signalId}</span>
                    <span className="ml-2 font-mono text-[12px] text-ink-3">{t.signalId}</span>
                  </td>
                  <td data-label="Flagged" className="num">{formatCount(t.flagged)}</td>
                  <td data-label="Judged" className="num">{formatCount(judgedOf(t))}</td>
                  <td data-label="Right" className="num">{formatCount(t.right)}</td>
                  <td data-label="Noise" className="num">{formatCount(t.noise)}</td>
                  <td data-label="Not sure" className="num">{formatCount(t.unsure)}</td>
                  <td data-label="Right, of right and noise">{shareWords(shareRight(t))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <p className="border-t border-rule px-5 py-3 text-[13px] text-ink-2">A signal carries a percentage once {MIN_JUDGED} of its flags are judged right or noise.</p>
      </section>

      <section className={`${PANEL} flex flex-col gap-4 px-5 py-4`} aria-label="Their answers" data-testid="pilot-answers">
        <div>
          <h3 className="text-[15px] font-semibold">What they told you</h3>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            Asked of them, and written here in their words. These go into the report as they are.
            {record.updatedAt ? ` Last saved ${formatDateTime(record.updatedAt)} by ${record.updatedBy}.` : ""}
          </p>
        </div>
        {closed ? null : <AnswersForm id={op.id} boardAsks={record.boardAsks ?? ""} hoursSaved={record.hoursSaved ?? ""} wouldPay={record.wouldPay ?? ""} />}
      </section>

      <section className={PANEL} aria-label="Yes or no" data-testid="pilot-decision" data-decision={record.decision ?? "none"}>
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">Yes or no to paying</h3>
            <p data-testid="decision-words" className={record.decision ? "font-medium" : "text-ink-2"}>
              {record.decision ? `They said ${record.decision}, on ${record.decisionOn}.` : "They have not said yet."}
            </p>
            {record.decisionNote ? <p className="text-[13px] text-ink-2">{record.decisionNote}</p> : null}
          </div>
          {closed ? null : (
            <DecisionButton id={op.id} name={op.name} today={today} held={record.decision ? { decision: record.decision, on: record.decisionOn ?? today, note: record.decisionNote ?? "" } : undefined} />
          )}
        </div>
        <p className="px-5 py-3 text-[13px] text-ink-2">
          {record.decision === "yes" ? (
            <>
              Agree what they pay on <Link href={`/platform/operators/${op.id}#billing`} className="text-blue underline underline-offset-2">{op.name}&apos;s page</Link>, under Pilot and billing.
            </>
          ) : (
            "If they say no, the pilot runs to its last day and Londa becomes read-only for them. Nothing is deleted."
          )}
        </p>
      </section>

      <section className={`${PANEL} flex flex-col items-start gap-3 px-5 py-4`} aria-label="The report" data-testid="pilot-report">
        <h3 className="text-[15px] font-semibold">The pilot report</h3>
        <p className="max-w-[720px] text-ink-2">
          One file with everything on this page: flag accuracy as their officer judged it, the retention result with its counts, hours
          saved, what they would pay, and their yes or no. It is written from the counts as last taken, so count again first. Save it as{" "}
          <span className="font-mono text-[13px]">docs/completed/PILOT_REPORT.md</span>. Downloading it is in both audit logs.
        </p>
        {/* A plain link: the app's own link asks for the address twice, and each asking is one line in the audit log. */}
        <a href={`/platform/operators/${op.id}/pilot/report`} className={buttonClass("primary")} data-testid="download-report">
          Download the report
        </a>
      </section>
    </>
  );
}
