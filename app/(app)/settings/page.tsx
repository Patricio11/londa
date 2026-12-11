import type { Metadata } from "next";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { JobProgress } from "@/components/jobs/JobProgress";
import { CheckRetentionButton, PruneButton } from "@/components/settings/RetentionControls";
import { formatCount, formatDateTime, weekLabel } from "@/lib/format";
import { latestJob } from "@/lib/jobs/store";
import { getPeriod, lastPruned, openReport, RAW } from "@/lib/retention/retention";
import { Hold } from "@/components/ui/Hold";
import { holds, ROLE_LABEL, TWO_FACTOR_ROLES } from "@/lib/guard/roles";
import { getOrg, STATUS_WORDS } from "@/lib/platform/operators";
import { askForRole, signedInWords } from "@/lib/role-words";
import { getSession } from "@/lib/session";
import { MakeKeyButton, RevokeKeyButton, WeeklyForm } from "@/components/settings/RhythmControls";
import { Disclosure } from "@/components/ui/Disclosure";
import { listKeys } from "@/lib/api/keys";
import { PLAYERS_PER_ASK, PLAYERS_PER_MINUTE } from "@/lib/api/limit";
import { getRhythm } from "@/lib/rhythm/store";
import { originOf } from "@/lib/rhythm/weekly";
import { parseWeekId } from "@/lib/week";
import { supportHistory } from "@/lib/support/support";
import { AskPromoteButton } from "@/components/requests/RequestButtons";
import { PromoSwitch } from "@/components/settings/PromoSwitch";
import { GROUP_LABEL, GROUP_OF, PRODUCT_LABEL } from "@/lib/engine/products";
import { getPromo } from "@/lib/guard/promo-store";
import { needsGrant, PROMO_PRODUCTS } from "@/lib/guard/promoted";
import { latestRequestFor } from "@/lib/platform/requests";

export const metadata: Metadata = { title: "Settings" };

const COUNTRY: Record<string, string> = { ZA: "South Africa" };
const CURRENCY: Record<string, string> = { ZAR: "South African rand (R)" };

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[220px_minmax(0,1fr)] rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  );
}

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) return null;
  if (!holds(session.member.roles, "team_and_settings.manage")) {
    return (
      <BlockedState title="Settings are not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not manage the settings. {askForRole(session)}
      </BlockedState>
    );
  }
  const org = (await getOrg(session.org.id))!;
  const promo = await getPromo(session.org.id);
  const [period, report, pruned, pruneJob] = await Promise.all([getPeriod(session.org.id), openReport(session.org.id), lastPruned(session.org.id), latestJob(session.org.id, "retention.prune")]);
  const visits = await supportHistory(session.org.id, 20);
  const [rhythm, keys] = await Promise.all([getRhythm(session.org.id), listKeys(session.org.id)]);
  const apiBase = originOf() ?? "https://your-londa-address";
  const asked = new Map(await Promise.all(PROMO_PRODUCTS.filter(needsGrant).map(async (p) => [p, await latestRequestFor(session.org.id, "promote_product", p)] as const)));
  return (
    <Hold on={Boolean(session.readOnly)}>
      <p className="max-w-[720px] text-ink-2">
        The operator as Londa holds it. The licence details are what the platform owner checked before {org.name} could use Londa,
        so only the platform owner changes them, and checks them again when they do. The assistant is switched on or off under
        Rules.
      </p>
      <section className="rounded-panel border border-rule bg-sheet" aria-label="Operator">
        <h2 className="border-b border-rule px-5 pt-4 pb-3.5 text-[15px] font-semibold">Operator</h2>
        <dl>
          <Row label="Name" testId="setting-name">{org.name}</Row>
          <Row label="Status">{STATUS_WORDS[org.status] ?? org.status}</Row>
          <Row label="Country">{COUNTRY[org.country] ?? org.country}</Row>
          <Row label="Province">{org.province ?? <span className="text-ink-3">Not recorded</span>}</Row>
          <Row label="Licensing board">{org.licensingBoard ?? <span className="text-ink-3">Not recorded</span>}</Row>
          <Row label="Licence number" testId="setting-licence"><span className="font-mono">{org.licenceNumber ?? ""}</span></Row>
          <Row label="Licence checked">
            {org.licenceCheckedAt ? (
              <>
                {formatDateTime(org.licenceCheckedAt)}, by {org.licenceCheckedBy}.
                <span className="mt-0.5 block text-[13px] text-ink-2">{org.licenceCheckNote}</span>
              </>
            ) : (
              <span className="font-medium">Not yet</span>
            )}
          </Row>
          <Row label="Time zone">{org.timezone}</Row>
          <Row label="Currency">{CURRENCY[org.currency] ?? org.currency}</Row>
        </dl>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="promo-title" data-testid="promo-settings">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 id="promo-title" className="text-[15px] font-semibold">What {org.name} promotes</h2>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            A promotional list can be built only for a product switched on here, and a player who plays nothing switched on is
            held back from every list. Protection covers every product, whatever is switched on. Casino products and virtual
            sports need the platform owner&apos;s grant first, which waits on the attorney&apos;s answer on casino games.
          </p>
        </div>
        <ul>
          {PROMO_PRODUCTS.map((p) => {
            const on = promo.on.includes(p);
            const granted = promo.granted.includes(p);
            const request = asked.get(p) ?? null;
            const state = !needsGrant(p)
              ? on ? "Promoted" : "Not promoted"
              : granted
                ? on ? "Promoted. Granted by the platform owner" : "Granted by the platform owner. Not switched on"
                : request?.status === "pending"
                  ? `Asked by ${request.askedBy} on ${formatDateTime(request.askedAt)}. Waiting for the platform owner`
                  : request?.status === "declined"
                    ? `Declined by ${request.decidedBy}: ${request.decisionNote}`
                    : "Not promoted. Needs the platform owner's grant";
            return (
              <li key={p} className="grid gap-2 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[220px_minmax(0,1fr)_auto] rail:items-center rail:gap-4" data-testid="promo-product" data-product={p} data-on={on ? "true" : "false"}>
                <span className="font-medium">
                  {PRODUCT_LABEL[p]}
                  <span className="ml-2 text-[12px] font-normal text-ink-3">{GROUP_LABEL[GROUP_OF[p]]}</span>
                </span>
                <span className="text-[14px] text-ink-2" data-testid="promo-state">{state}</span>
                {!needsGrant(p) || granted ? (
                  <PromoSwitch product={p} label={PRODUCT_LABEL[p]} on={on} />
                ) : request?.status === "pending" ? (
                  <span className="text-[13px] text-ink-3">Asked</span>
                ) : session.support ? (
                  <span className="text-[13px] text-ink-3">Its own admin asks</span>
                ) : (
                  <AskPromoteButton product={p} label={PRODUCT_LABEL[p]} />
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="retention-title" data-testid="retention-settings">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 id="retention-title" className="text-[15px] font-semibold">How long raw rows are kept</h2>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            The bets, deposits, withdrawals, game sessions and bonuses your files brought in are kept for the period agreed with
            Londa, then reported here. Nothing is deleted until an operator admin says so. The daily summary, the weekly lists,
            signed packs and the audit log are never pruned.
          </p>
        </div>
        {pruneJob && (pruneJob.status === "queued" || pruneJob.status === "running") ? (
          <div className="px-5 py-4">
            <JobProgress id={pruneJob.id} initial={{ status: pruneJob.status, step: pruneJob.step, done: pruneJob.done, total: pruneJob.total }} title="Deleting rows past the period" />
          </div>
        ) : (
          <dl>
            <Row label="Period" testId="retention-period">
              {period.months ? (
                <>
                  {period.months} months. Recorded by {period.setBy}{period.setAt ? ` on ${formatDateTime(period.setAt)}` : ""}.
                  <span className="mt-0.5 block text-[13px] text-ink-2">{period.note}</span>
                </>
              ) : (
                <span className="font-medium">Not recorded yet. The platform owner records it from your agreement with Londa. Until then nothing is pruned.</span>
              )}
            </Row>
            {period.months ? (
              <Row label="Past the period now" testId="retention-report">
                {report ? (
                  <div className="flex flex-col items-start gap-3">
                    <p>
                      <span className="font-medium">{formatCount(report.total)} rows</span> from before {report.cutoff}, counted {formatDateTime(report.madeAt)}.
                    </p>
                    <table className="ltable max-w-[420px]" data-testid="retention-counts">
                      <thead>
                        <tr>
                          <th scope="col">Kind of row</th>
                          <th scope="col" className="text-right">Past the period</th>
                        </tr>
                      </thead>
                      <tbody>
                        {RAW.map(({ table, label }) => (
                          <tr key={table}>
                            <td data-lead>{label}</td>
                            <td data-label="Past the period" className="text-right font-mono">{formatCount(report.counts[table] ?? 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="flex flex-wrap items-start gap-3">
                      {session.support ? null : <PruneButton report={report.id} total={formatCount(report.total)} cutoff={report.cutoff} />}
                      <CheckRetentionButton />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-ink-2">Nothing is past the period.</p>
                    <CheckRetentionButton />
                  </div>
                )}
              </Row>
            ) : null}
            {pruned ? (
              <Row label="Last deleted" testId="retention-last">
                {formatCount(Object.values(pruned.removed ?? {}).reduce((a, b) => a + b, 0))} rows from before {pruned.cutoff}, on{" "}
                {pruned.finishedAt ? formatDateTime(pruned.finishedAt) : ""}, decided by {pruned.decidedByLabel}.
              </Row>
            ) : null}
            {pruneJob?.status === "failed" ? (
              <Row label="Last attempt">
                <span className="font-medium" role="alert">{pruneJob.error}</span>
              </Row>
            ) : null}
          </dl>
        )}
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="weekly-title" data-testid="weekly-settings">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 id="weekly-title" className="text-[15px] font-semibold">The Monday email</h2>
          <p className="max-w-[640px] text-[13px] text-ink-2">
            Each Monday Londa writes to everyone on the team who has a sign-in: the week&apos;s counts for what their role works on,
            and a link. It never names a player. Admins, protection officers and viewers also get the audit log&apos;s seal for each
            day of the week before, to keep.
          </p>
        </div>
        <dl>
          <Row label="Now" testId="weekly-state">
            {rhythm.weeklyOn ? `Goes out on Mondays at ${rhythm.weeklyAt}, South African time.` : "Switched off. An unsigned evidence pack is still said each Monday, to those who sign."}
            {rhythm.changedAt ? <span className="block text-[13px] text-ink-2">Set by {rhythm.changedBy}, {formatDateTime(rhythm.changedAt)}.</span> : null}
          </Row>
          <Row label="Last written" testId="weekly-last">
            {rhythm.weeklySentWeek && parseWeekId(rhythm.weeklySentWeek) ? `For ${weekLabel(parseWeekId(rhythm.weeklySentWeek)!).week.toLowerCase()}, ${weekLabel(parseWeekId(rhythm.weeklySentWeek)!).range}.` : "Not yet."}
          </Row>
          <Row label="Change">
            <WeeklyForm on={rhythm.weeklyOn} at={rhythm.weeklyAt} />
          </Row>
        </dl>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="keys-title" data-testid="key-settings">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 pt-4 pb-3.5">
          <div className="min-w-0">
            <h2 id="keys-title" className="text-[15px] font-semibold">Keys for your own systems</h2>
            <p className="max-w-[640px] text-[13px] text-ink-2">
              Your CRM or bonus engine can ask Londa, before a promotion goes out, whether a player may be promoted to. It shows a
              key. The answer is the same one every list in Londa gives, a system can only ask and never change anything, and
              every question is in your audit log under the key&apos;s name.
            </p>
          </div>
          <MakeKeyButton />
        </div>
        {keys.length === 0 ? (
          <p className="px-5 py-3 text-ink-2" data-testid="no-keys">No key has been made. Nothing outside Londa can ask it anything.</p>
        ) : (
          <table className="ltable" data-testid="keys-table">
            <thead>
              <tr>
                <th scope="col">System</th>
                <th scope="col">Made</th>
                <th scope="col">Last asked</th>
                <th scope="col" className="num">Players asked about</th>
                <th scope="col">State</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <DetailRow
                  key={k.id}
                  data-testid="key-row"
                  data-key={k.name}
                  data-revoked={k.revokedAt ? "true" : "false"}
                  kind="Key for another system"
                  title={k.name}
                  description="Lets one of your systems ask Londa whether a player is locked or held back."
                  tone="lock"
                  stamp={<Stamp tone={k.revokedAt ? "plain" : "lock"}>{k.revokedAt ? "Revoked" : "Working"}</Stamp>}
                  opens={`Details of the key ${k.name}`}
                  detail={
                    <>
                      <Facts
                        rows={[
                          ["Key", <span key="h" className="font-mono text-[13px]">ends {k.hint}</span>],
                          ["Made", <span key="m" className="font-mono text-[13px]">{formatDateTime(k.createdAt)}</span>],
                          ["Made by", k.createdBy],
                          ["Last asked", k.lastUsedAt ? <span key="l" className="font-mono text-[13px]">{formatDateTime(k.lastUsedAt)}</span> : "Never"],
                          ["Players asked about", <span key="p" className="font-mono text-[13px]">{formatCount(k.asked)}</span>],
                          ["Revoked", k.revokedAt ? <span key="r" className="font-mono text-[13px]">{formatDateTime(k.revokedAt)}</span> : null],
                          ["Revoked by", k.revokedAt ? k.revokedBy : null],
                        ]}
                      />
                      <FactsNote>
                        {k.revokedAt
                          ? "A revoked key is refused from the moment it was revoked and cannot be turned back on. Make a new one if the system still needs to ask."
                          : "The whole key was shown once, when it was made. Londa keeps only its last characters. If it may have leaked, revoke it and make another."}
                      </FactsNote>
                    </>
                  }
                >
                  <td data-lead>
                    <span className="font-medium">{k.name}</span>
                    <span className="block font-mono text-[12px] text-ink-3">ends {k.hint}</span>
                  </td>
                  <td data-label="Made">{formatDateTime(k.createdAt)}<span className="block text-[13px] text-ink-2">{k.createdBy}</span></td>
                  <td data-label="Last asked">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Never"}</td>
                  <td data-label="Players asked about" className="num">{formatCount(k.asked)}</td>
                  <td data-label="State">
                    {k.revokedAt ? (
                      <>Revoked<span className="block text-[13px] text-ink-2">{formatDateTime(k.revokedAt)}, {k.revokedBy}</span></>
                    ) : (
                      <div className="flex flex-wrap items-center justify-end gap-3 rail:justify-start"><span>Working</span><RevokeKeyButton id={k.id} name={k.name} /></div>
                    )}
                  </td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        )}
        <div className="border-t border-rule px-5 py-2">
          <Disclosure summary="How a system asks" testId="how-to-ask">
            <div className="flex max-w-[720px] flex-col gap-3 pb-2">
              <p>The key goes in the header <span className="font-mono text-ink">Authorization: Bearer</span> and then the key. Answers are JSON.</p>
              <div>
                <p className="font-medium text-ink">One player</p>
                <pre className="overflow-x-auto rounded-tag border border-rule bg-sheet-2 px-3 py-2 font-mono text-[12px] text-ink">{`GET ${apiBase}/api/v1/promotable?player=PLAYER-CODE

{"player": "PLAYER-CODE", "promotable": false,
 "reasons": ["self_excluded"], "why": ["Self-excluded"],
 "week": "2026-W49", "lists_current": true}`}</pre>
              </div>
              <div>
                <p className="font-medium text-ink">Up to {PLAYERS_PER_ASK} players</p>
                <pre className="overflow-x-auto rounded-tag border border-rule bg-sheet-2 px-3 py-2 font-mono text-[12px] text-ink">{`POST ${apiBase}/api/v1/promotable
{"players": ["CODE-1", "CODE-2"]}`}</pre>
              </div>
              <p>
                Promote only when <span className="font-mono text-ink">promotable</span> is true. A player Londa does not know is never
                cleared, and nobody is cleared while this week&apos;s lists have not been made. A key may ask about {formatCount(PLAYERS_PER_MINUTE)} players
                a minute.
              </p>
              <div>
                <p className="font-medium text-ink">The audit log&apos;s daily seals, to keep in your own store</p>
                <pre className="overflow-x-auto rounded-tag border border-rule bg-sheet-2 px-3 py-2 font-mono text-[12px] text-ink">{`GET ${apiBase}/api/v1/audit-seal`}</pre>
              </div>
            </div>
          </Disclosure>
        </div>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-label="Signing in">
        <h2 className="border-b border-rule px-5 pt-4 pb-3.5 text-[15px] font-semibold">Signing in</h2>
        <dl>
          <Row label="Who may join">Only someone an operator admin invites, from Team.</Row>
          <Row label="Authenticator app">
            Asked of every {TWO_FACTOR_ROLES.filter((r) => r !== "platform_admin").map((r) => ROLE_LABEL[r].toLowerCase()).join(" and ")}, as well as a password.
          </Row>
          <Row label="Password">At least 12 characters. A forgotten password is reset from an emailed link that works once, for one hour.</Row>
        </dl>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-label="Londa support access" data-testid="support-visits">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Londa support access</h2>
          <p className="max-w-[640px] text-[13px] text-ink-2">
            Nobody at Londa sees your players by default. When something here needs fixing or setting up, Londa&apos;s platform owner
            can come in for one hour at a time, with a reason. They work as &quot;Londa support&quot;: every step is in your audit
            log under that name. They cannot change your team, delete your rows, ask requests for you, or export your promo lists.
          </p>
        </div>
        {visits.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">Nobody from Londa has worked inside {session.org.name}.</p>
        ) : (
          <ul>
            {visits.map((v) => (
              <li key={v.id} className="border-b border-rule px-5 py-3 last:border-b-0" data-testid="support-visit">
                <span className="font-medium">{v.by}</span>, {formatDateTime(v.startedAt)} {v.endedAt ? `to ${formatDateTime(v.endedAt)}` : <span className="font-medium">and here now</span>}
                <span className="block text-[13px] text-ink-2">{v.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Hold>
  );
}
