import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { BREACH_LABEL, checkSends, type Breach } from "@/lib/sends/check";
import { getSession } from "@/lib/session";
import { dayFromIso, localDayOf } from "@/lib/week";
import { askForRole, signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Messages sent" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

const CHANNEL: Record<string, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  email: "Email",
  app: "App",
  push: "Push",
  other: "Other",
};

const LEVEL_WORD: Record<string, string> = {
  concern: "Concern",
  act_now: "Act now",
};

/** One sentence for each reason a message should not have gone, from the records as they stood when it was sent. */
function why(b: Breach): string[] {
  const out: string[] = [];
  if (b.lock) {
    out.push(
      b.lock.kind === "protect"
        ? `Locked for harm${b.lock.level ? ` at ${LEVEL_WORD[b.lock.level] ?? b.lock.level}` : ""} since the data to ${formatDayWithYear(dayFromIso(b.lock.since))}.`
        : `Under review since ${formatDayWithYear(dayFromIso(b.lock.since))}.`,
    );
  }
  if (b.exclusionRequestedAt) out.push(`Asked to self-exclude on ${formatDateTime(b.exclusionRequestedAt)}.`);
  if (b.breaches.includes("no_consent")) {
    const read = b.purpose === null ? " The file gave no purpose, so it is read as marketing." : "";
    if (!b.knownPlayer) out.push(`Not in any players file, so no opt-in is on record.${read}`);
    else if (b.optInAt && b.optInAt.getTime() > b.sentAt.getTime()) out.push(`Opted in on ${formatDateTime(b.optInAt)}, after this was sent.${read}`);
    else out.push(`No marketing opt-in on record.${read}`);
  }
  return out;
}

export default async function SentPage() {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "evidence_and_audit.read")) {
    return (
      <BlockedState title="Messages sent is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not read the evidence. {askForRole(session)}
      </BlockedState>
    );
  }

  const check = await checkSends(session.org.id);
  const canImport = can(session.member.roles, "imports.run");

  if (check.messages === 0) {
    return (
      <>
        <p className="max-w-[720px] text-ink-2">
          Londa sends nothing. Your own sending tool does. Import its file of what it sent, and to whom, and Londa names every message that reached a
          player who was locked, self-excluded or without marketing consent when it was sent.
        </p>
        <EmptyState action={canImport ? <LinkButton href="/imports/new">Import a file</LinkButton> : null}>
          No file of messages sent has been imported.
          {canImport ? "" : " An operator admin imports it."}
        </EmptyState>
      </>
    );
  }

  const span = check.first && check.last ? `${formatDayWithYear(localDayOf(check.first))} to ${formatDayWithYear(localDayOf(check.last))}` : "";

  return (
    <>
      <LedgerLine
        label="Messages sent"
        figures={[
          {
            value: formatCount(check.messages),
            label: "messages read",
            testId: "count-messages",
          },
          {
            value: formatCount(check.breaches.length),
            label: "reached a player held back",
            testId: "count-reached",
          },
          {
            value: formatCount(check.byKind.locked),
            label: "locked",
            testId: "count-locked",
          },
          {
            value: formatCount(check.byKind.self_excluded),
            label: "self-excluded",
            testId: "count-excluded",
          },
          {
            value: formatCount(check.byKind.no_consent),
            label: "no marketing consent",
            testId: "count-no-consent",
          },
        ]}
      />
      <p className="max-w-[720px] text-ink-2">
        Every message your sending tool says it sent from {span}, read against how each player stood at the moment it went out. A Protect lock holds
        from the Monday its list was for. A self-exclusion holds from the moment the player asked. A service message needs no marketing consent, but
        should never reach a locked or excluded player.
      </p>

      <section className={PANEL} aria-label="Messages that reached a player held back" data-testid="breaches">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Messages that reached a player held back</h2>
          <p className="text-[13px] text-ink-2">Newest first. Take each one up with whoever runs the campaign.</p>
        </div>
        {check.breaches.length === 0 ? (
          <p className="px-5 py-4 text-ink-2" data-testid="no-breaches">
            None. No message in the file reached a player who was locked, self-excluded or without marketing consent.
          </p>
        ) : (
          <table className="ltable" data-testid="breaches-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Sent</th>
                <th scope="col">Message</th>
                <th scope="col">Campaign</th>
                <th scope="col">Channel</th>
                <th scope="col">Held back as</th>
                <th scope="col">Why</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {check.breaches.map((b) => (
                <DetailRow
                  key={b.sendId}
                  data-send={b.sendId}
                  data-code={b.playerCode}
                  data-breaches={b.breaches.join(" ")}
                  kind="Message sent"
                  mono
                  tone="protect"
                  stamp={<Stamp tone="protect">Reached a player held back</Stamp>}
                  title={b.sendId}
                  description={`Sent to ${b.playerCode}, who was held back when it went out.`}
                  foot={
                    <>
                      <LinkButton href={`/players/${encodeURIComponent(b.playerCode)}`} prefetch={false} variant="primary">
                        Open the player&rsquo;s page
                      </LinkButton>
                    </>
                  }
                  opens={`Details of message ${b.sendId} to ${b.playerCode}`}
                  detail={
                    <>
                      <Facts
                        rows={[
                          [
                            "Player",
                            <span key="p" className="font-mono text-[13px] font-medium">
                              {b.playerCode}
                            </span>,
                          ],
                          [
                            "Sent",
                            <span key="s" className="font-mono text-[13px]">
                              {formatDateTime(b.sentAt)}
                            </span>,
                          ],
                          ["Campaign", b.campaign],
                          ["Channel", CHANNEL[b.channel] ?? b.channel],
                          ["Purpose", b.purpose ?? "None given in the file, so it is read as marketing."],
                          [
                            "Held back as",
                            <span key="h" className="font-medium">
                              {b.breaches.map((k) => BREACH_LABEL[k]).join(", ")}
                            </span>,
                          ],
                          [
                            "Why",
                            <ul key="w" className="flex flex-col gap-1">
                              {why(b).map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>,
                          ],
                        ]}
                      />
                      <FactsNote>
                        This is how the player stood at the moment the message went out, not how they stand today. Take it up with whoever runs the
                        campaign: Londa did not send it and cannot recall it.
                      </FactsNote>
                    </>
                  }
                >
                  <td data-lead>
                    <Link
                      href={`/players/${encodeURIComponent(b.playerCode)}`}
                      prefetch={false}
                      className="font-mono font-medium whitespace-nowrap hover:text-blue"
                    >
                      {b.playerCode}
                    </Link>
                  </td>
                  <td data-label="Sent" className="font-mono text-[13px]">
                    {formatDateTime(b.sentAt)}
                  </td>
                  <td data-label="Message" className="font-mono text-[13px] whitespace-nowrap">
                    {b.sendId}
                  </td>
                  <td data-label="Campaign">{b.campaign}</td>
                  <td data-label="Channel">
                    {CHANNEL[b.channel] ?? b.channel}, {b.purpose ?? "no purpose given"}
                  </td>
                  <td data-label="Held back as" className="font-medium">
                    {b.breaches.map((k) => BREACH_LABEL[k]).join(", ")}
                  </td>
                  <td data-label="Why" className="text-ink-2">
                    {why(b).join(" ")}
                  </td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
