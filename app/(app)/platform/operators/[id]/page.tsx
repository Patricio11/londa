import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ExitButton, InviteAdminButton, LicenceCheckButton, ResetSignInButton, RetentionButton, SuspendButton } from "@/components/admin/PlatformControls";
import { EditOperatorButton, SupportButton } from "@/components/admin/ConsoleControls";
import { OperatorBilling } from "@/components/admin/OperatorBilling";
import { getClock } from "@/lib/clock";
import { CreateConnectorButton, RemoveConnectorButton, SetDropKeyButton } from "@/components/admin/ConnectorSetup";
import { filesBox } from "@/lib/connectors/box";
import { readPublicKey } from "@/lib/connectors/keys";
import { kindsWords } from "@/lib/connectors/schedule";
import { inTrouble, isReady, listConnectors, stateWords } from "@/lib/connectors/store";
import { noteOperatorOpened } from "@/lib/platform/opened";
import { PROVINCES } from "@/lib/platform/operators";
import { SUPPORT_MINUTES, supportHistory } from "@/lib/support/support";
import { exitOf } from "@/lib/exit/store";
import { LONGEST_MONTHS, openReportFor, SHORTEST_MONTHS } from "@/lib/retention/retention";
import { BlockedState } from "@/components/ui/State";
import { formatCount, formatDateTime } from "@/lib/format";
import { needsTwoFactor, ROLE_LABEL } from "@/lib/guard/roles";
import { getOperator, openInvitations, staffOf, STATUS_WORDS } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";
import { RevokePromoteButton } from "@/components/requests/RequestButtons";
import { PRODUCT_LABEL } from "@/lib/engine/products";
import { getPromo } from "@/lib/guard/promo-store";
import { NEEDS_GRANT, promoted } from "@/lib/guard/promoted";

export const metadata: Metadata = { title: "Operator" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[200px_minmax(0,1fr)] rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default async function OperatorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ invite?: string }> }) {
  const page = await platformPage("platform.operators", "Operators");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const op = await getOperator((await params).id);
  if (!op) {
    return (
      <BlockedState title="No such operator" action={<Link href="/platform/operators" className="text-blue underline underline-offset-2">All operators</Link>}>
        Nothing on Londa has that address.
      </BlockedState>
    );
  }
  const inviteError = (await searchParams).invite;
  const [staff, invites, promo, exit, waiting, support, connectors, box] = await Promise.all([staffOf(op.id), openInvitations(op.id), getPromo(op.id), exitOf(op.id), openReportFor(op.id), supportHistory(op.id, 10), listConnectors(op.id), filesBox()]);
  // Looking is on the record too: the operator sees who at Londa opened its record, once a day for each person.
  await noteOperatorOpened(page.session, op);
  const closed = op.status === "closed";
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/platform/operators" className="self-start text-[13px] text-blue underline underline-offset-2">
          All operators
        </Link>
        <h2 className="text-[22px] font-semibold tracking-[-0.01em]" data-testid="operator-name">
          {op.name}
        </h2>
        <p className="font-medium" data-testid="operator-status">
          {STATUS_WORDS[op.status] ?? op.status}
          {op.status === "suspended" && op.suspendedReason ? <span className="font-normal text-ink-2">: {op.suspendedReason}</span> : null}
        </p>
      </div>
      {inviteError ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          The operator was added, but the first admin was not invited: {inviteError}
        </p>
      ) : null}

      <section className={PANEL} aria-label="Licence">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <h3 className="text-[15px] font-semibold">Licence</h3>
          {closed ? null : (
            <span className="flex flex-wrap gap-2">
              <EditOperatorButton op={{ id: op.id, name: op.name, province: op.province, licensingBoard: op.licensingBoard, licenceNumber: op.licenceNumber }} provinces={PROVINCES} />
              <LicenceCheckButton id={op.id} again={Boolean(op.licenceCheckedAt)} />
            </span>
          )}
        </div>
        <dl>
          <Row label="Licence number"><span className="font-mono">{op.licenceNumber}</span></Row>
          <Row label="Licensing board">{op.licensingBoard}</Row>
          <Row label="Province">{op.province}</Row>
          <Row label="Checked">
            {op.licenceCheckedAt ? (
              <span data-testid="licence-checked">
                {formatDateTime(op.licenceCheckedAt)}, by {op.licenceCheckedBy}.
                <span className="mt-0.5 block text-[13px] text-ink-2">{op.licenceCheckNote}</span>
              </span>
            ) : (
              <span className="font-medium" data-testid="licence-checked">Not yet. Nobody at {op.name} can use Londa until it is.</span>
            )}
          </Row>
        </dl>
      </section>

      <OperatorBilling op={op} now={getClock().now()} />

      <section className={`${PANEL} flex flex-wrap items-center justify-between gap-3 px-5 py-4`} aria-label="The pilot" data-testid="pilot-link">
        <div>
          <h3 className="text-[15px] font-semibold">The pilot&apos;s steps and report</h3>
          <p className="max-w-[640px] text-[13px] text-ink-2">
            The agreement signed, what &quot;kept&quot; means, how their officer judged the flags, the counts, and the report at the end.
          </p>
        </div>
        <Link href={`/platform/operators/${op.id}/pilot`} className="text-blue underline underline-offset-2" data-testid="open-pilot">
          Open the pilot
        </Link>
      </section>

      <section className={PANEL} aria-label="Promotion grants" data-testid="promo-grants">
        <div className={HEAD}>
          <h3 className="text-[15px] font-semibold">Promotion</h3>
          <p className="text-[13px] text-ink-2">
            Promotes: {promoted(promo).map((p) => PRODUCT_LABEL[p].toLowerCase()).join(", ") || "nothing"}. Casino products and virtual
            sports need your grant, asked for on Requests. The attorney&apos;s answer on casino games is still awaited.
          </p>
        </div>
        {promo.granted.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">Nothing granted.</p>
        ) : (
          <ul>
            {NEEDS_GRANT.filter((p) => promo.granted.includes(p)).map((p) => (
              <li key={p} className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-testid="promo-grant" data-product={p}>
                <span>
                  <span className="font-medium">{PRODUCT_LABEL[p]}</span>
                  <span className="ml-2 text-[13px] text-ink-2">{promo.on.includes(p) ? "Granted and switched on" : "Granted, not switched on"}</span>
                </span>
                <RevokePromoteButton orgId={op.id} product={p} label={PRODUCT_LABEL[p]} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Staff">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">Staff</h3>
            <p className="text-[13px] text-ink-2">The operator admins invite everyone else. Shown so you can help with signing in.</p>
          </div>
          {closed ? null : <InviteAdminButton id={op.id} />}
        </div>
        {staff.length === 0 && invites.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">Nobody yet. Invite the first operator admin.</p>
        ) : (
          <table className="ltable" data-testid="operator-staff">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Signs in as</th>
                <th scope="col">Roles</th>
                <th scope="col">Authenticator app</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {staff.map((m) => (
                <tr key={m.id} data-member={m.displayName}>
                  <td data-lead className="font-medium">{m.displayName}</td>
                  <td data-label="Signs in as">{m.email ?? <span className="text-ink-3">No sign-in: a sample member</span>}</td>
                  <td data-label="Roles">{m.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                  <td data-label="Authenticator app">{!m.userId ? <span className="text-ink-3">Not applicable</span> : m.twoFactor ? "On" : needsTwoFactor(m.roles) ? <span className="font-medium">Asked for at next sign-in</span> : "Not set up"}</td>
                  <td data-label="">{m.userId && m.twoFactor ? <ResetSignInButton id={op.id} memberId={m.id} name={m.displayName} /> : null}</td>
                </tr>
              ))}
              {invites.map((i) => (
                <tr key={i.id} data-invite={i.email}>
                  <td data-lead className="text-ink-2">Invited</td>
                  <td data-label="Signs in as">{i.email}</td>
                  <td data-label="Roles">{i.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                  <td data-label="Authenticator app" className="text-ink-3">Not joined yet</td>
                  <td data-label="" className="text-[13px] text-ink-3">Works until {formatDateTime(i.expiresAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={PANEL} aria-label="Support access" data-testid="support-panel">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">Support access</h3>
            <p className="max-w-[640px] text-[13px] text-ink-2">
              To fix or set something up inside {op.name}, go in for {SUPPORT_MINUTES} minutes with a reason. This is the only way anyone at Londa
              sees an operator&apos;s players, and the operator sees every visit.
            </p>
          </div>
          {closed ? null : <SupportButton id={op.id} name={op.name} minutes={SUPPORT_MINUTES} />}
        </div>
        {support.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">Nobody from Londa has worked inside {op.name}.</p>
        ) : (
          <ul data-testid="support-history">
            {support.map((s) => (
              <li key={s.id} className="border-b border-rule px-5 py-3 last:border-b-0">
                <span className="font-medium">{s.by}</span>, {formatDateTime(s.startedAt)} {s.endedAt ? `to ${formatDateTime(s.endedAt)}` : <span className="font-medium">and still open</span>}
                <span className="block text-[13px] text-ink-2">{s.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Connectors" data-testid="connectors-panel">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">Connectors</h3>
            <p className="max-w-[640px] text-[13px] text-ink-2">
              A standing way for {op.name}&apos;s files to arrive with nobody uploading them. You set one up. Its own admin switches it on and says when
              files are due. {box ? "" : "Londa's files box is not set up or is switched off, so a drop folder cannot be made yet: see Integrations."}
            </p>
          </div>
          {closed || op.isSample ? null : <CreateConnectorButton id={op.id} name={op.name} boxReady={Boolean(box)} />}
        </div>
        {op.isSample ? (
          <p className="px-5 py-3 text-ink-2">The sample operator has no connectors: its files are generated, not sent.</p>
        ) : connectors.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">None.</p>
        ) : (
          <ul data-testid="operator-connectors">
            {connectors.map((c) => {
              const key = c.publicKey ? readPublicKey(c.publicKey) : null;
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-connector={c.name}>
                  <div className="min-w-0">
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-[13px] text-ink-2">{c.kind === "drop" ? "Drop folder" : "Fetch from the operator's server"}</span>
                    <span className={`block ${inTrouble(c) ? "font-semibold" : ""}`} data-testid="connector-state">
                      {c.kind === "drop" && !c.provisionedAt ? "Needs a key before the operator can use it" : c.kind === "pull" && !isReady(c) ? "Waiting for the operator's admin to enter and test the server's details" : stateWords(c)}
                    </span>
                    {c.kind === "drop" ? (
                      <span className="block text-[13px] text-ink-2">
                        Account <span className="font-mono">{c.dropAccount}</span>
                        {key && !("error" in key) ? <>, key <span className="font-mono break-all">{key.fingerprint}</span></> : null}
                      </span>
                    ) : c.host ? (
                      <span className="block text-[13px] text-ink-2">Server <span className="font-mono">{c.host}</span></span>
                    ) : null}
                    <span className="block text-[13px] text-ink-2">
                      {c.lastLookAt ? `Last look, ${formatDateTime(c.lastLookAt)}: ${c.lastLookOk ? "worked" : c.lastLookMessage}` : "Not looked yet."}
                      {c.on && c.missing.length > 0 ? ` Missing: ${kindsWords(c.missing)}.` : ""}
                    </span>
                  </div>
                  {closed ? null : (
                    <span className="flex flex-wrap gap-2">
                      {c.kind === "drop" ? <SetDropKeyButton id={op.id} connector={c.id} name={c.name} has={Boolean(c.provisionedAt)} /> : null}
                      <RemoveConnectorButton id={op.id} connector={c.id} name={c.name} drop={c.kind === "drop"} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Retention" data-testid="retention-panel">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className="text-[15px] font-semibold">How long raw rows are kept</h3>
            <p className="text-[13px] text-ink-2">Bets, deposits, withdrawals, game sessions and bonuses, as the operator&apos;s files brought them in.</p>
          </div>
          {closed ? null : <RetentionButton id={op.id} months={op.retentionMonths} shortest={SHORTEST_MONTHS} longest={LONGEST_MONTHS} />}
        </div>
        <dl>
          <Row label="Period">
            {op.retentionMonths ? (
              <span data-testid="retention-period">
                {op.retentionMonths} months. Recorded {op.retentionSetAt ? formatDateTime(op.retentionSetAt) : ""} by {op.retentionSetBy}.
                <span className="mt-0.5 block text-[13px] text-ink-2">{op.retentionNote}</span>
              </span>
            ) : (
              <span className="font-medium" data-testid="retention-period">Not recorded. Nothing is pruned until it is.</span>
            )}
          </Row>
          <Row label="Past the period now">
            {waiting ? (
              <span data-testid="retention-waiting">
                {formatCount(waiting.total)} rows from before {waiting.cutoff}, reported {formatDateTime(waiting.madeAt)}.{" "}
                {waiting.status === "deleting" ? "Being deleted now." : "Waiting for an operator admin to delete them."}
              </span>
            ) : (
              <span className="text-ink-2">Nothing reported.</span>
            )}
          </Row>
          <Row label="Pruned so far">{op.prunedBefore ? `Rows from before ${op.prunedBefore} are deleted.` : <span className="text-ink-2">Nothing yet.</span>}</Row>
        </dl>
      </section>

      {closed ? null : (
      <section className={`${PANEL} flex flex-col items-start gap-3 px-5 py-4`} aria-label="Suspension">
        <h3 className="text-[15px] font-semibold">{op.status === "suspended" ? "Suspended" : "Suspend"}</h3>
        <p className="max-w-[640px] text-ink-2">
          {op.status === "suspended"
            ? `Suspended ${op.suspendedAt ? formatDateTime(op.suspendedAt) : ""}. Nobody at ${op.name} can use Londa until it is reinstated.`
            : "Suspending stops everyone at the operator from using Londa, at once. Nothing is deleted."}
        </p>
        <SuspendButton id={op.id} suspended={op.status === "suspended"} />
      </section>
      )}

      <section className={`${PANEL} flex flex-col items-start gap-3 px-5 py-4`} aria-label="Leaving" data-testid="exit-panel">
        <h3 className="text-[15px] font-semibold">{closed ? "Left" : "Leaving Londa"}</h3>
        {exit && exit.status !== "failed" ? (
          <>
            <p className="max-w-[640px] text-ink-2">
              {exit.status === "done"
                ? `Its records were exported and its data deleted on ${exit.finishedAt ? formatDateTime(exit.finishedAt) : ""}. The audit log is kept.`
                : "Its records are being exported and its data deleted."}
            </p>
            <Link href={`/platform/operators/${op.id}/exit`} className="text-blue underline underline-offset-2" data-testid="exit-link">
              {exit.status === "done" ? "The certificate and the export" : "See how far it has got"}
            </Link>
          </>
        ) : (
          <>
            <p className="max-w-[640px] text-ink-2">
              When an operator leaves, one action exports its records to a file and then deletes its data, and writes a certificate of
              what was removed. The audit log is kept. {op.status === "suspended" ? "" : "Suspend the operator first, so nobody there is working while it runs."}
            </p>
            {op.status === "suspended" && !op.isSample ? <ExitButton id={op.id} name={op.name} /> : null}
            {op.isSample ? <p className="text-[13px] text-ink-2">The sample operator is rebuilt from its generator, not closed.</p> : null}
          </>
        )}
      </section>
    </>
  );
}
