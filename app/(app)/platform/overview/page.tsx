import type { Metadata } from "next";
import { GoRow } from "@/components/ui/DetailRow";
import Link from "next/link";
import type { ReactNode } from "react";
import { getClock } from "@/lib/clock";
import { formatCount, formatDateTime } from "@/lib/format";
import { LATELY_DAYS, platformFigures } from "@/lib/platform/figures";
import { STATUS_WORDS } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Overview" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

function Figure({ label, value, note, testId }: { label: string; value: string; note?: string; testId: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-rule px-5 py-3.5 last:border-b-0 rail:border-r rail:border-b-0 rail:last:border-r-0">
      <dt className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">{label}</dt>
      <dd className="font-mono text-[22px] font-medium tracking-[-0.01em]" data-testid={testId}>{value}</dd>
      {note ? <dd className="text-[12px] text-ink-2">{note}</dd> : null}
    </div>
  );
}

function WaitingRow({ n, href, children, testId }: { n: number; href: string; children: ReactNode; testId: string }) {
  if (n === 0) return null;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-testid={testId}>
      <span>
        <span className="mr-2 font-mono font-medium">{formatCount(n)}</span>
        {children}
      </span>
      <Link href={href} className="text-blue underline underline-offset-2">Open</Link>
    </li>
  );
}

const when = (d: Date | null) => (d ? formatDateTime(d) : <span className="text-ink-3">Never</span>);

export default async function PlatformOverview() {
  const page = await platformPage("platform.operators", "The platform's figures");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const f = await platformFigures(getClock().now());
  const w = f.waiting;
  const nothingWaiting = w.licenceChecks + w.requests + w.retentionReports + w.breachesOpen + w.jobsFailed + w.emailsKept + w.emailsFailed + w.connectors + f.support.length === 0;
  const live = f.operators.filter((o) => o.op.status !== "closed");
  const nameOf = new Map(f.operators.map((o) => [o.op.id, o.op.name]));
  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Londa as a whole: every operator, what is waiting on you, and how much each is using it. These are counts and dates. No
        player&apos;s record is read to make this page.
      </p>

      <section className={PANEL} aria-label="Waiting for you" data-testid="waiting">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Waiting for you</h2>
        </div>
        {nothingWaiting ? (
          <p className="px-5 py-3.5 text-ink-2" data-testid="nothing-waiting">Nothing is waiting.</p>
        ) : (
          <ul>
            <WaitingRow n={w.licenceChecks} href="/platform/operators" testId="wait-licence">{w.licenceChecks === 1 ? "operator waits" : "operators wait"} for the licence check.</WaitingRow>
            <WaitingRow n={w.requests} href="/requests" testId="wait-requests">{w.requests === 1 ? "request" : "requests"} to grant or decline.</WaitingRow>
            <WaitingRow n={w.breachesOpen} href="/platform/breaches" testId="wait-breaches">{w.breachesOpen === 1 ? "breach is" : "breaches are"} not closed.</WaitingRow>
            <WaitingRow n={w.jobsFailed} href="/platform/work" testId="wait-work">{w.jobsFailed === 1 ? "piece" : "pieces"} of background work failed in the last {LATELY_DAYS} days.</WaitingRow>
            {f.operators.filter((o) => o.connectorsInTrouble > 0).map((o) => (
              <WaitingRow key={o.op.id} n={o.connectorsInTrouble} href={`/platform/operators/${o.op.id}`} testId="wait-connectors">
                {o.connectorsInTrouble === 1 ? "connector" : "connectors"} of {o.op.name} cannot be read, or {o.connectorsInTrouble === 1 ? "has" : "have"} files missing that were due.
              </WaitingRow>
            ))}
            <WaitingRow n={w.emailsFailed} href="/platform/integrations" testId="wait-email-failed">{w.emailsFailed === 1 ? "email" : "emails"} failed to send in the last {LATELY_DAYS} days.</WaitingRow>
            <WaitingRow n={w.emailsKept} href="/platform/integrations" testId="wait-email-kept">{w.emailsKept === 1 ? "email was" : "emails were"} kept, not sent, because the email service is off. Pass the links on yourself.</WaitingRow>
            <WaitingRow n={w.retentionReports} href="/platform/operators" testId="wait-retention">{w.retentionReports === 1 ? "operator has" : "operators have"} rows past the agreed period, waiting for its own admin to delete them.</WaitingRow>
            {f.support.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-testid="wait-support">
                <span>
                  Support access is open: {s.by} in {nameOf.get(s.orgId) ?? "an operator"}, since {formatDateTime(s.startedAt)}.
                </span>
                <Link href={`/platform/operators/${s.orgId}`} className="text-blue underline underline-offset-2">Open</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="The platform in figures">
        <dl className="grid rail:grid-cols-4">
          <Figure label="Operators" value={formatCount(live.length)} testId="fig-operators" note={`${formatCount(f.byStatus.active ?? 0)} active, ${formatCount(f.byStatus.pending ?? 0)} waiting, ${formatCount(f.byStatus.suspended ?? 0)} suspended, ${formatCount(f.byStatus.closed ?? 0)} left`} />
          <Figure label="Staff" value={formatCount(f.staff)} testId="fig-staff" note={`${formatCount(f.people)} ${f.people === 1 ? "person has" : "people have"} a sign-in`} />
          <Figure label="Players held" value={formatCount(f.totals.players)} testId="fig-players" note={`${formatCount(f.totals.rawRows)} raw rows`} />
          <Figure label={`Sign-ins, ${LATELY_DAYS} days`} value={formatCount(f.totals.signIns)} testId="fig-sign-ins" note={`${formatCount(f.totals.importsLately)} files imported`} />
        </dl>
      </section>

      <section className={PANEL} aria-label="What each operator holds">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">What each operator holds</h2>
          <p className="text-[13px] text-ink-2">How many, and how fresh. Keep, Protect and locked are the sizes of its newest week&apos;s lists.</p>
        </div>
        {live.length === 0 ? (
          <p className="px-5 py-3.5 text-ink-2">No operator yet.</p>
        ) : (
          <table className="ltable" data-testid="holds-table">
            <thead>
              <tr>
                <th scope="col">Operator</th>
                <th scope="col" className="num">Players</th>
                <th scope="col" className="num">Raw rows</th>
                <th scope="col">Last import</th>
                <th scope="col">Newest week</th>
                <th scope="col" className="num">Keep</th>
                <th scope="col" className="num">Protect</th>
                <th scope="col" className="num">Locked</th>
              </tr>
            </thead>
            <tbody>
              {live.map((o) => (
                <GoRow key={o.op.id} href={`/platform/operators/${o.op.id}`} data-operator={o.op.name}>
                  <td data-lead>
                    <Link href={`/platform/operators/${o.op.id}`} className="font-medium text-blue hover:text-blue-press">{o.op.name}</Link>
                    {o.op.status === "active" ? null : <span className="block text-[12px] font-medium">{STATUS_WORDS[o.op.status] ?? o.op.status}</span>}
                  </td>
                  <td data-label="Players" className="num">{formatCount(o.players)}</td>
                  <td data-label="Raw rows" className="num">{formatCount(o.rawRows)}</td>
                  <td data-label="Last import" className="font-mono text-[13px] whitespace-nowrap">{when(o.lastImport)}</td>
                  <td data-label="Newest week" className="font-mono text-[13px]">{o.week ?? <span className="text-ink-3">None</span>}</td>
                  <td data-label="Keep" className="num">{formatCount(o.keep)}</td>
                  <td data-label="Protect" className="num">{formatCount(o.protect)}</td>
                  <td data-label="Locked" className="num">{formatCount(o.locked)}</td>
                </GoRow>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={PANEL} aria-label="How each operator uses Londa">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">How each operator uses Londa</h2>
          <p className="text-[13px] text-ink-2">The last {LATELY_DAYS} days, counted from each operator&apos;s audit log: files imported, player pages opened, promo lists exported. Packs signed is since it joined.</p>
        </div>
        {live.length === 0 ? (
          <p className="px-5 py-3.5 text-ink-2">No operator yet.</p>
        ) : (
          <table className="ltable" data-testid="use-table">
            <thead>
              <tr>
                <th scope="col">Operator</th>
                <th scope="col" className="num">Staff</th>
                <th scope="col" className="num">Sign-ins</th>
                <th scope="col">Last sign-in</th>
                <th scope="col" className="num">Files in</th>
                <th scope="col" className="num">Player pages</th>
                <th scope="col" className="num">Lists out</th>
                <th scope="col" className="num">Packs signed</th>
                <th scope="col" className="num">Work failed</th>
                <th scope="col" className="num">Connectors on</th>
              </tr>
            </thead>
            <tbody>
              {live.map((o) => (
                <GoRow key={o.op.id} href={`/platform/operators/${o.op.id}`} data-operator={o.op.name}>
                  <td data-lead className="font-medium">{o.op.name}</td>
                  <td data-label="Staff" className="num">{formatCount(o.op.staff)}</td>
                  <td data-label="Sign-ins" className="num">{formatCount(o.signIns)}</td>
                  <td data-label="Last sign-in" className="font-mono text-[13px] whitespace-nowrap">{when(o.lastSignIn)}</td>
                  <td data-label="Files imported" className="num">{formatCount(o.importsLately)}</td>
                  <td data-label="Player pages opened" className="num">{formatCount(o.playerPages)}</td>
                  <td data-label="Lists exported" className="num">{formatCount(o.listsExported)}</td>
                  <td data-label="Packs signed, ever" className="num">{formatCount(o.packsSigned)}</td>
                  <td data-label="Work failed" className={o.jobsFailed ? "num font-medium" : "num"}>{formatCount(o.jobsFailed)}</td>
                  <td data-label="Connectors on" className="num">{formatCount(o.connectorsOn)}</td>
                </GoRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
