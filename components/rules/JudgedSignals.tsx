import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { PROTECT_SIGNALS, type SignalId } from "@/lib/engine/types";
import { formatCount } from "@/lib/format";
import { addTallies, bySignal, judgedOf, MIN_JUDGED, shareRight, shareWords, type Tally, VERDICT_MEANS } from "@/lib/pilot/words";
import { judgedTallies } from "@/lib/work/verdicts";

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

function judged(t: Tally, version?: number) {
  const share = shareRight(t);
  const name = SIGNAL_NAME[t.signalId as SignalId] ?? t.signalId;
  return {
    kind: "Signal, as judged",
    title: name,
    description: version === undefined ? `${t.signalId}, under every version of the rules together.` : `${t.signalId}, under version ${version} of the rules.`,
    tone: "protect" as const,
    opens: version === undefined ? `How ${name} has been judged` : `How ${name} was judged under version ${version}`,
    foot: (
      <>
        <LinkButton href="/rules">Its threshold</LinkButton>
        <LinkButton href="/protect?tab=judge" variant="primary">
          Judge the flags
        </LinkButton>
      </>
    ),
    detail: (
      <>
        <Facts
          rows={[
            ["Flagged", <span key="f" className="font-mono text-[13px]">{formatCount(t.flagged)}</span>],
            ["Judged", <span key="j" className="font-mono text-[13px]">{formatCount(judgedOf(t))}</span>],
            ["Right", <span key="r" className="font-mono text-[13px]">{formatCount(t.right)}</span>],
            ["Noise", <span key="n" className="font-mono text-[13px]">{formatCount(t.noise)}</span>],
            ["Not sure", <span key="u" className="font-mono text-[13px]">{formatCount(t.unsure)}</span>],
            ["Right, of right and noise", <span key="s" className="font-medium">{shareWords(share)}</span>],
          ]}
        />
        <FactsNote>
          Right: {VERDICT_MEANS.right} Noise: {VERDICT_MEANS.noise} A signal that is mostly noise wants a stricter threshold. One that is mostly right may be
          missing players, and could be loosened.
        </FactsNote>
      </>
    ),
  };
}

function Cells({ t }: { t: Tally }) {
  const share = shareRight(t);
  return (
    <>
      <td data-label="Flagged" className="num">{formatCount(t.flagged)}</td>
      <td data-label="Judged" className="num">{formatCount(judgedOf(t))}</td>
      <td data-label="Right" className="num" data-testid="judged-right">{formatCount(t.right)}</td>
      <td data-label="Noise" className="num" data-testid="judged-noise">{formatCount(t.noise)}</td>
      <td data-label="Not sure" className="num">{formatCount(t.unsure)}</td>
      <td data-label="Right, of right and noise" data-testid="judged-share" className={share.kind === "share" ? "font-mono font-medium" : "text-ink-3"}>
        {shareWords(share)}
      </td>
    </>
  );
}

/**
 * How each Protect signal has been judged by the protection officer (ROADMAP.md Phase 13), in all
 * and under each version of the rules, so a threshold is moved on what was seen and the next
 * version can be held against the last.
 */
export async function JudgedSignals({ orgId, version }: { orgId: string; version: number }) {
  const { tallies, weeks } = await judgedTallies(orgId);
  const signals = bySignal(tallies, PROTECT_SIGNALS);
  const all = addTallies(tallies);
  const versions = [...new Set(tallies.map((t) => t.version))].sort((a, b) => b - a);
  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Each Protect flag can be judged on{" "}
        <Link href="/protect?tab=judge" className="text-blue underline underline-offset-2">
          Protect, Judge the flags
        </Link>
        . This is how the verdicts fall, signal by signal. A signal that is mostly noise wants a stricter threshold. One that is mostly
        right may be missing players, and could be loosened. The rules are at version {version}.
      </p>
      <section className={`${PANEL} px-5 py-4`} data-testid="judged-total" data-judged={judgedOf(all)}>
        <p>
          <span className="font-mono font-medium">{formatCount(judgedOf(all))}</span> of <span className="font-mono font-medium">{formatCount(all.flagged)}</span> flags judged, across{" "}
          {weeks === 1 ? "1 week" : `${formatCount(weeks)} weeks`}.{" "}
          <span className="text-ink-2">
            {formatCount(all.right)} right, {formatCount(all.noise)} noise, {formatCount(all.unsure)} not sure.
          </span>
        </p>
        <ul className="mt-2 flex max-w-[720px] list-disc flex-col gap-0.5 pl-5 text-[13px] text-ink-2">
          <li>Right: {VERDICT_MEANS.right}</li>
          <li>Noise: {VERDICT_MEANS.noise}</li>
          <li>Not sure: {VERDICT_MEANS.unsure}</li>
          <li>A signal gets a percentage once {MIN_JUDGED} of its flags are judged right or noise. Under that it says too few to say.</li>
        </ul>
      </section>

      <section className={PANEL} aria-labelledby="judged-by-signal">
        <h2 id="judged-by-signal" className="px-4 py-3 text-[15px] font-semibold desk:px-5">By signal, every version together</h2>
        {signals.length === 0 ? (
          <p className="border-t border-rule px-4 py-3 text-ink-2 desk:px-5">No Protect flag has been raised yet, so there is nothing to judge.</p>
        ) : (
          <table className="ltable" data-testid="judged-signals">
            <thead>
              <tr>
                <th scope="col">Signal</th>
                <th scope="col" className="num">Flagged</th>
                <th scope="col" className="num">Judged</th>
                <th scope="col" className="num">Right</th>
                <th scope="col" className="num">Noise</th>
                <th scope="col" className="num">Not sure</th>
                <th scope="col">Right, of right and noise</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {signals.map((t) => (
                <DetailRow key={t.signalId} data-signal={t.signalId} {...judged(t)}>
                  <td data-lead>
                    <span className="font-medium">{SIGNAL_NAME[t.signalId as SignalId] ?? t.signalId}</span>
                    <span className="ml-2 font-mono text-[12px] text-ink-3">{t.signalId}</span>
                  </td>
                  <Cells t={t} />
                </DetailRow>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {versions.length > 1 ? (
        <section className={PANEL} aria-labelledby="judged-by-version">
          <header className="flex flex-col gap-1 px-4 py-3 desk:px-5">
            <h2 id="judged-by-version" className="text-[15px] font-semibold">Version against version</h2>
            <p className="text-[13px] text-ink-2">The same signals under each version of the rules that raised a flag, newest first: whether a change made a signal more right.</p>
          </header>
          <table className="ltable" data-testid="judged-versions">
            <thead>
              <tr>
                <th scope="col">Signal</th>
                <th scope="col">Rules</th>
                <th scope="col" className="num">Flagged</th>
                <th scope="col" className="num">Judged</th>
                <th scope="col" className="num">Right</th>
                <th scope="col" className="num">Noise</th>
                <th scope="col" className="num">Not sure</th>
                <th scope="col">Right, of right and noise</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {signals.flatMap((s) =>
                versions
                  .map((v) => tallies.find((t) => t.signalId === s.signalId && t.version === v))
                  .filter((t): t is Tally => Boolean(t))
                  .map((t) => (
                    <DetailRow key={`${t.signalId}-${t.version}`} data-signal={t.signalId} data-version={t.version} {...judged(t, t.version)}>
                      <td data-lead>
                        <span className="font-medium">{SIGNAL_NAME[t.signalId as SignalId] ?? t.signalId}</span>
                      </td>
                      <td data-label="Rules">Version {t.version}</td>
                      <Cells t={t} />
                    </DetailRow>
                  )),
              )}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
