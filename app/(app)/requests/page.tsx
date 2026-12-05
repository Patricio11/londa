import type { Metadata } from "next";
import Link from "next/link";
import { Check, Clock, Undo2, X } from "lucide-react";
import { DecideButtons, WithdrawButton } from "@/components/requests/RequestButtons";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { formatCount, formatDateTime, weekLabel } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { isProduct, PRODUCT_LABEL } from "@/lib/engine/products";
import { listRequests, REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL, type PlatformRequest, type RequestStatus } from "@/lib/platform/requests";
import { getSession } from "@/lib/session";
import { parseWeekId } from "@/lib/week";
import { signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Requests" };

const PANEL = "rounded-panel border border-rule bg-sheet";

const STATUS_ICON: Record<RequestStatus, typeof Check> = { pending: Clock, granted: Check, declined: X, withdrawn: Undo2 };

/** What a request is about, in words, with where to find it. */
function about(r: PlatformRequest, ownOrg: boolean): { words: string; href: string | null } {
  if (r.kind === "reopen_week") {
    const week = parseWeekId(r.subject);
    const label = week ? weekLabel(week) : null;
    return { words: label ? `${label.week}, ${label.range}` : r.subject, href: ownOrg && week ? `/desk?week=${week.id}` : null };
  }
  if (r.kind === "promote_product") {
    return { words: `Promotion of ${isProduct(r.subject) ? PRODUCT_LABEL[r.subject] : r.subject}`, href: ownOrg ? "/settings" : null };
  }
  if (r.kind === "connector") {
    return { words: r.subject === "drop" ? "A drop folder on Londa's files box" : "Londa fetching from the operator's own server", href: ownOrg ? "/connectors" : `/platform/operators/${r.orgId}` };
  }
  const month = parseMonth(r.subject);
  return { words: month ? `Evidence pack, ${month.label}` : r.subject, href: ownOrg && month ? `/evidence/${month.id}` : null };
}

export default async function RequestsPage() {
  const session = await getSession();
  if (!session) return null;
  const roles = session.member.roles;
  const platform = can(roles, "platform.requests");
  if (!platform && !can(roles, "requests.read")) {
    return (
      <BlockedState title="Requests are not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not ask the platform owner for anything. An
        operator admin asks to reopen a frozen week, and a protection officer asks to re-issue a signed pack.
      </BlockedState>
    );
  }

  // Every operator's requests only from Londa's own side. Anywhere else (the demo's platform
  // owner sits in the sample operator) the list is that operator's own.
  const requests = await listRequests(platform && session.org.kind === "platform" ? null : session.org.id);
  const waiting = requests.filter((r) => r.status === "pending").length;

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        {platform
          ? "What operators have asked of you. Each is something Londa will not let an operator do alone, because it changes a record others rely on. Your decision and your note are written to the operator's audit log."
          : "What this operator has asked of the platform owner. A frozen week is reopened, or a signed pack re-issued, only when the platform owner grants it. Every request and every decision is written to the audit log."}
      </p>

      <p className="text-[13px] text-ink-2" data-testid="requests-count">
        <span className="font-mono text-ink">{formatCount(waiting)}</span> waiting, <span className="font-mono text-ink">{formatCount(requests.length)}</span> in all.
      </p>

      {requests.length === 0 ? (
        <section className={`${PANEL} px-5 py-4`} data-testid="requests-empty">
          <EmptyState>
            {platform
              ? "No operator has asked for anything yet."
              : "Nothing has been asked yet. An operator admin asks from the Desk, on a week that has frozen. A protection officer asks from a signed evidence pack."}
          </EmptyState>
        </section>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="requests-list">
          {requests.map((r) => {
            // The platform owner does not open an operator's Desk or packs, so for them it is words, not a link.
            const what = about(r, !platform && r.orgId === session.org.id);
            const Icon = STATUS_ICON[r.status];
            const mine = r.askedById === session.member.id;
            return (
              <li key={r.id} className={`${PANEL} flex flex-col gap-3 px-5 py-4`} data-testid="request" data-status={r.status} data-kind={r.kind}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <h2 className="text-[15px] font-semibold">{REQUEST_KIND_LABEL[r.kind]}</h2>
                    <p className="text-ink-2">
                      {what.href ? (
                        <Link href={what.href} className="font-medium text-blue hover:text-blue-press">{what.words}</Link>
                      ) : (
                        what.words
                      )}
                      {platform ? <span className="text-ink-3"> · {r.orgName}</span> : null}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-tag border border-rule-strong px-2 py-0.5 text-[13px] font-medium whitespace-nowrap" data-testid="request-status">
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
                    {REQUEST_STATUS_LABEL[r.status]}
                  </span>
                </div>

                <div className="flex flex-col gap-1 border-l-2 border-rule pl-3">
                  <p className="text-[13px] text-ink-3">
                    Asked by {r.askedBy}, {formatDateTime(r.askedAt)}
                  </p>
                  <p className="whitespace-pre-line break-words" data-testid="request-note">{r.note}</p>
                </div>

                {r.status === "granted" || r.status === "declined" ? (
                  <div className="flex flex-col gap-1 border-l-2 border-rule-strong pl-3" data-testid="request-decision">
                    <p className="text-[13px] text-ink-3">
                      {r.status === "granted" ? "Granted" : "Declined"} by {r.decidedBy}, {formatDateTime(r.decidedAt!)}
                    </p>
                    <p className="whitespace-pre-line break-words">{r.decisionNote}</p>
                  </div>
                ) : r.status === "withdrawn" ? (
                  <p className="text-[13px] text-ink-3">Withdrawn by {r.askedBy}, {formatDateTime(r.decidedAt!)}.</p>
                ) : null}

                {r.status === "pending" && platform && r.kind === "promote_product" ? (
                  <p className="text-[13px] text-ink-2" data-testid="legal-open">
                    Legal question 5, on promoting casino games, is still with the attorney. A grant lets this operator switch the
                    product on; it can be taken back on the operator&apos;s page.
                  </p>
                ) : null}
                {r.status === "pending" && platform ? <DecideButtons id={r.id} what={`${REQUEST_KIND_LABEL[r.kind]}, ${what.words}`} /> : null}
                {r.status === "pending" && !platform && mine ? <WithdrawButton id={r.id} /> : null}
                {r.status === "pending" && !platform && !mine ? (
                  <p className="text-[13px] text-ink-2">Only {r.askedBy}, who asked, can withdraw it.</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
