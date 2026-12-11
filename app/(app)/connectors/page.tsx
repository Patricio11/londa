import type { Metadata } from "next";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import Link from "next/link";
import type { ReactNode } from "react";
import { AskConnectorButton, ChangeKeyButton, ConnectorSwitch, LookNowButton, PullForm, ScheduleForm, TestPullButton } from "@/components/connectors/ConnectorControls";
import { JobProgress } from "@/components/jobs/JobProgress";
import { LinkButton } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { BlockedState } from "@/components/ui/State";
import { getBoxRow } from "@/lib/connectors/box";
import { readPublicKey } from "@/lib/connectors/keys";
import { DAY_NAMES, dueWords, kindsWords, lookWords } from "@/lib/connectors/schedule";
import { inTrouble, isReady, listConnectors, listFiles, stateWords, type Connector, type ConnectorFile } from "@/lib/connectors/store";
import { formatCount, formatDateTime } from "@/lib/format";
import { Hold } from "@/components/ui/Hold";
import { holds } from "@/lib/guard/roles";
import { FILE_KINDS, isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { latestJobFor } from "@/lib/jobs/store";
import { latestRequestFor } from "@/lib/platform/requests";
import { askForRole, signedInWords } from "@/lib/role-words";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Connectors" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const SUB = "border-t border-rule px-5 py-4";
const SUBHEAD = "text-[13px] font-semibold";

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="grid gap-0.5 py-1.5 rail:grid-cols-[180px_minmax(0,1fr)] rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  );
}

function bytes(n: number): string {
  if (n < 1024) return `${formatCount(n)} bytes`;
  if (n < 1024 * 1024) return `${formatCount(Math.round(n / 1024))} KB`;
  return `${formatCount(Math.round(n / (1024 * 1024)))} MB`;
}

/** What became of a file, as it stands now: a person may have finished or discarded a held one since. */
function outcome(f: ConnectorFile): { words: string; strong: boolean; open: boolean } {
  const open = f.importStatus === "uploaded" || f.importStatus === "checked";
  if (f.status === "refused") return { words: "Refused", strong: true, open: false };
  if (f.status === "duplicate") return { words: "Not imported again", strong: false, open: false };
  if (f.status === "failed") return { words: "Could not be read", strong: true, open: false };
  if (f.status === "fetching") return { words: "Being read", strong: false, open: false };
  if (f.importStatus === "committed") return { words: f.status === "held" ? "Imported, finished by a person" : "Imported", strong: false, open: false };
  if (f.importStatus === "abandoned") return { words: "Discarded by a person", strong: false, open: false };
  if (f.status === "held") return { words: "Held for a person", strong: true, open };
  return { words: "On its way through", strong: false, open: false };
}

async function ConnectorPanel({ c, orgId, box }: { c: Connector; orgId: string; box: { host: string; port: string; on: boolean } | null }) {
  const [files, job] = await Promise.all([listFiles(orgId, c.id, 40), latestJobFor(orgId, c.id)]);
  const ready = isReady(c);
  const key = c.publicKey ? readPublicKey(c.publicKey) : null;
  const s = c.schedule;
  const working = job && (job.status === "queued" || job.status === "running");
  return (
    <section className={PANEL} aria-label={c.name} data-testid="connector" data-connector={c.name} data-on={c.on ? "true" : "false"}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3.5">
        <div>
          <h2 className="text-[17px] font-semibold">{c.name}</h2>
          <p className="text-[13px] text-ink-2">{c.kind === "drop" ? "A drop folder: your system sends files to Londa's files box." : "A fetch: Londa collects files from your own server."}</p>
          <p className={inTrouble(c) ? "mt-1 font-semibold" : "mt-1 font-medium"} data-testid="connector-state">{stateWords(c)}</p>
        </div>
        <ConnectorSwitch id={c.id} name={c.name} on={c.on} ready={ready} />
      </div>

      {c.on && c.failingSince ? (
        <p role="alert" className="mx-5 mb-4 rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2" data-testid="connector-failing">
          <span className="font-medium">Londa has not been able to read it since {formatDateTime(c.failingSince)}.</span> {c.lastLookMessage} Londa keeps trying. No file is imported meanwhile.
        </p>
      ) : null}
      {c.on && c.missing.length > 0 ? (
        <p role="alert" className="mx-5 mb-4 rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2" data-testid="connector-missing">
          <span className="font-medium">Due{c.dueChecked ? ` by ${formatDateTime(c.dueChecked)}` : ""} and not arrived: {kindsWords(c.missing)}.</span> The lists are worked out from the files Londa already has.
        </p>
      ) : null}

      {c.kind === "drop" ? (
        <div className={SUB}>
          <h3 className={SUBHEAD}>Where your system sends the files</h3>
          {!ready ? (
            <p className="mt-1 text-ink-2">Londa is still setting the folder up. Once it has a key, the address appears here.</p>
          ) : (
            <>
              <dl className="mt-1">
                <Row label="Server" testId="drop-host">{box ? <span className="font-mono">{box.host}</span> : <span className="font-medium">Londa&apos;s files box is not set up.</span>}</Row>
                <Row label="Port"><span className="font-mono">{box?.port ?? ""}</span></Row>
                <Row label="Protocol">SFTP, signing in with a key. There is no password.</Row>
                <Row label="User name" testId="drop-account"><span className="font-mono">{c.dropAccount}</span></Row>
                <Row label="Folder"><span className="font-mono">incoming</span></Row>
                <Row label="Key it takes" testId="drop-key">
                  <span className="font-mono text-[13px] break-all">{key && !("error" in key) ? key.fingerprint : "None"}</span>
                </Row>
              </dl>
              {box && !box.on ? <p className="mt-2 font-medium">Londa&apos;s files box is switched off at the moment, so nothing is collected from it.</p> : null}
              <p className="mt-2 max-w-[720px] text-[13px] text-ink-2">
                Send CSV files, each named for what it holds: players, deposits, withdrawals, games, bets, sessions, bonuses, limits or sends, with anything
                after it (bets-2026-12-01.csv). While a file is still being written, end its name in .part and rename it when it is whole: Londa leaves
                unfinished names alone. Once Londa has read a file it removes it from the folder.
              </p>
              <div className="mt-3"><ChangeKeyButton id={c.id} name={c.name} /></div>
            </>
          )}
        </div>
      ) : (
        <div className={SUB}>
          <h3 className={SUBHEAD}>Your server</h3>
          {c.hasSecret ? (
            <>
              <dl className="mt-1">
                <Row label="Server" testId="pull-host"><span className="font-mono">{c.host}</span>, port <span className="font-mono">{c.port}</span></Row>
                <Row label="Signs in as"><span className="font-mono">{c.username}</span>, with {c.secretHint}</Row>
                <Row label="Folder"><span className="font-mono">{c.folder}</span></Row>
                <Row label="Server's key"><span className="font-mono text-[13px] break-all">{c.hostKey}</span></Row>
                <Row label="Tested" testId="pull-tested">{c.testedAt ? `Worked on ${formatDateTime(c.testedAt)}.` : <span className="font-medium">Not yet. It switches on once a test has worked.</span>}</Row>
              </dl>
              <p className="mt-2 max-w-[720px] text-[13px] text-ink-2">
                Londa reads every CSV file in the folder that it has not read before, and leaves your files where they are. Name each for what it holds
                (bets-2026-12-01.csv), and end a name in .part while the file is still being written.
              </p>
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <TestPullButton id={c.id} />
              </div>
              <div className="mt-3">
                <Disclosure summary="Change the server's details" testId="change-pull">
                  <PullForm id={c.id} details={{ host: c.host ?? "", port: String(c.port ?? 22), username: c.username ?? "", folder: c.folder ?? "/", auth: c.auth ?? "key", hasSecret: c.hasSecret, hostKey: c.hostKey }} />
                </Disclosure>
              </div>
            </>
          ) : (
            <div className="mt-2">
              <p className="mb-4 max-w-[720px] text-[13px] text-ink-2">
                Give Londa a way in to one folder on your SFTP server and nothing else: an account that can read that folder, with a key or password made
                only for Londa. Londa connects from its own server in South Africa.
              </p>
              <PullForm id={c.id} details={{ host: c.host ?? "", port: String(c.port ?? 22), username: c.username ?? "", folder: c.folder ?? "/", auth: c.auth ?? "key", hasSecret: false, hostKey: c.hostKey }} />
            </div>
          )}
        </div>
      )}

      <div className={SUB}>
        <h3 className={SUBHEAD}>Schedule</h3>
        <p className="mt-1" data-testid="schedule-words">
          {lookWords(c.kind, s)} {dueWords(s.due)}
        </p>
        <p className="text-[13px] text-ink-2">
          A file goes in by itself only when nothing about it is new: the same columns a person matched before, and no word Londa has not been told the
          meaning of. {s.onUnreadable === "hold" ? "If any of its rows cannot be read, the file is held for a person." : "Rows that cannot be read are set aside and the rest is written."} Anything else is held, and
          finished on the Imports screen.
        </p>
        <div className="mt-3">
          <Disclosure summary="Change the schedule" testId="change-schedule">
            <ScheduleForm
              id={c.id}
              pull={c.kind === "pull"}
              schedule={{ every: s.every, at: s.at, expect: s.due !== null, days: s.due?.days ?? [0, 1, 2, 3, 4, 5, 6], by: s.due?.by ?? "06:00", kinds: s.due?.kinds ?? [], onUnreadable: s.onUnreadable }}
              dayNames={DAY_NAMES}
              kinds={FILE_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            />
          </Disclosure>
        </div>
      </div>

      <div className={SUB}>
        <h3 className={SUBHEAD}>Looks</h3>
        {working ? (
          <div className="mt-2">
            <JobProgress id={job.id} initial={{ status: job.status, step: job.step, done: job.done, total: job.total }} title="Looking for new files" />
          </div>
        ) : (
          <>
            <p className="mt-1" data-testid="last-look">
              {c.lastLookAt ? (
                <>
                  Last look, {formatDateTime(c.lastLookAt)}: <span className={c.lastLookOk ? "" : "font-medium"}>{c.lastLookMessage}</span>
                </>
              ) : (
                "Londa has not looked yet."
              )}
              {c.on && c.nextLookAt ? <span className="text-ink-2"> Next look by {formatDateTime(c.nextLookAt)}.</span> : null}
            </p>
            {job?.status === "failed" && job.kind === "connector.look" && !c.failingSince ? <p className="mt-1 font-medium">{job.error}</p> : null}
            {c.on ? <div className="mt-3"><LookNowButton id={c.id} /></div> : null}
          </>
        )}
      </div>

      <div className="border-t border-rule">
        <h3 className={`${SUBHEAD} px-5 pt-4 pb-2`}>What it has brought in</h3>
        {files.length === 0 ? (
          <p className="px-5 pb-4 text-ink-2">Nothing yet.</p>
        ) : (
          <table className="ltable" data-testid="connector-files">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col">Read</th>
                <th scope="col" className="num">Size</th>
                <th scope="col">What became of it</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {files.map((f) => {
                const o = outcome(f);
                return (
                  <DetailRow
                    key={f.id}
                    data-file={f.name}
                    data-status={f.status}
                    kind="File read"
                    title={f.name}
                    mono
                    description={`Read from ${c.name} on ${formatDateTime(f.at)}.`}
                    tone={o.strong ? "protect" : "plain"}
                    stamp={<Stamp tone={o.strong ? "protect" : "plain"}>{o.words}</Stamp>}
                    opens={`Details of the file ${f.name}`}
                    foot={
                      f.importId && (o.open || f.importStatus === "committed") ? (
                        <LinkButton href={`/imports/${f.importId}`} variant="primary">
                          {o.open ? "Finish it on the Imports screen" : "Open the import"}
                        </LinkButton>
                      ) : undefined
                    }
                    detail={
                      <>
                        <Facts
                          rows={[
                            ["Connector", c.name],
                            ["Kind of file", f.importKind && isFileKind(f.importKind) ? KIND_LABEL[f.importKind] : "Not worked out"],
                            ["Read", <span key="r" className="font-mono text-[13px]">{formatDateTime(f.at)}</span>],
                            ["Size", <span key="s" className="font-mono text-[13px]">{bytes(f.size)}</span>],
                            ["What became of it", <span key="o" className="font-medium">{o.words}</span>],
                            ["Rows added", f.importStatus === "committed" ? <span key="a" className="font-mono text-[13px]">{formatCount(f.rowsAdded ?? 0)}</span> : null],
                            ["Rows updated", f.importStatus === "committed" ? <span key="u" className="font-mono text-[13px]">{formatCount(f.rowsUpdated ?? 0)}</span> : null],
                            ["Rows set aside", f.importStatus === "committed" ? <span key="x" className="font-mono text-[13px]">{formatCount(f.rowsSetAside ?? 0)}</span> : null],
                          ]}
                        />
                        {f.note && f.importStatus !== "committed" && f.importStatus !== "abandoned" ? <FactsNote>{f.note}</FactsNote> : null}
                      </>
                    }
                  >
                    <td data-lead>
                      <span className="font-mono text-[13px] break-all">{f.name}</span>
                      {f.importKind && isFileKind(f.importKind) ? <span className="block text-[12px] text-ink-3">{KIND_LABEL[f.importKind]}</span> : null}
                    </td>
                    <td data-label="Read" className="font-mono text-[13px] whitespace-nowrap">{formatDateTime(f.at)}</td>
                    <td data-label="Size" className="num">{bytes(f.size)}</td>
                    <td data-label="What became of it" data-long>
                      <span className={o.strong ? "font-semibold" : undefined}>{o.words}</span>
                      {f.importStatus === "committed" ? (
                        <span className="text-ink-2">
                          : {formatCount(f.rowsAdded ?? 0)} added, {formatCount(f.rowsUpdated ?? 0)} updated{(f.rowsSetAside ?? 0) > 0 ? `, ${formatCount(f.rowsSetAside ?? 0)} set aside` : ""}
                        </span>
                      ) : null}
                      {f.note && f.importStatus !== "committed" && f.importStatus !== "abandoned" ? <span className="block max-w-[520px] text-[13px] text-ink-2">{f.note}</span> : null}
                      {f.importId && (o.open || f.importStatus === "committed") ? (
                        <Link href={`/imports/${f.importId}`} className="block text-[13px] text-blue underline underline-offset-2">
                          {o.open ? "Finish it on the Imports screen" : "Open the import"}
                        </Link>
                      ) : null}
                    </td>
                  </DetailRow>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default async function ConnectorsPage() {
  const session = await getSession();
  if (!session) return null;
  if (!holds(session.member.roles, "team_and_settings.manage") || session.org.kind !== "operator") {
    return (
      <BlockedState title="Connectors are not part of your role" action={<LinkButton href="/go">Back</LinkButton>}>
        {signedInWords(session)} in a role that does not run the connectors. {askForRole(session)}
      </BlockedState>
    );
  }
  if (session.demo) {
    return (
      <BlockedState title="Connectors are not in the demo" action={<LinkButton href="/imports">See how files are imported</LinkButton>}>
        A connector brings an operator&apos;s files in by itself, on a schedule, from a folder its own system sends them to or from its own server.
        The demo&apos;s files are generated, so there is nothing to connect. With an account, an operator admin runs them here.
      </BlockedState>
    );
  }
  const orgId = session.org.id;
  const [connectors, boxRow, askedDrop, askedPull] = await Promise.all([listConnectors(orgId), getBoxRow(), latestRequestFor(orgId, "connector", "drop"), latestRequestFor(orgId, "connector", "pull")]);
  const box = boxRow?.settings.host ? { host: boxRow.settings.host, port: boxRow.settings.port ?? "2222", on: boxRow.on } : null;
  const waiting = [askedDrop, askedPull].filter((r) => r?.status === "pending");
  return (
    <Hold on={Boolean(session.readOnly)}>
      <p className="max-w-[720px] text-ink-2">
        A connector brings {session.org.name}&apos;s files in without anyone uploading them. Each file goes through the same check as an upload, is
        audited the same way, and the weekly lists are scored again as soon as it lands. Londa sets a connector up. You switch it on, and say when
        files are due.
      </p>
      {waiting.map((r) => (
        <p key={r!.id} className="rounded-tag border border-rule bg-sheet-2 px-3 py-2" data-testid="connector-asked">
          {r!.subject === "drop" ? "A drop folder" : "A fetch from your server"} was asked for by {r!.askedBy} on {formatDateTime(r!.askedAt)}. Waiting for the platform owner.
        </p>
      ))}
      {connectors.length === 0 ? (
        <section className={`${PANEL} flex flex-col items-start gap-3 px-5 py-5`} data-testid="no-connectors">
          <h2 className="text-[15px] font-semibold">No connector yet</h2>
          <p className="max-w-[640px] text-ink-2">
            Two kinds. A drop folder: your betting platform sends its exports over SFTP to a folder that is yours alone, on Londa&apos;s files box in
            South Africa. Or a fetch: Londa collects them from an SFTP server of your own. Until one is set up, files are uploaded on the Imports screen.
          </p>
          {session.support ? <p className="text-[13px] text-ink-3">Its own admin asks. From Londa&apos;s side, set one up on the operator&apos;s page.</p> : waiting.length === 0 ? <AskConnectorButton /> : null}
        </section>
      ) : (
        <>
          {connectors.map((c) => (
            <ConnectorPanel key={c.id} c={c} orgId={orgId} box={box} />
          ))}
          {session.support || waiting.length > 0 ? null : (
            <div>
              <AskConnectorButton />
            </div>
          )}
        </>
      )}
    </Hold>
  );
}
