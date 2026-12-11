import type { Metadata } from "next";
import Link from "next/link";
import { GoRow } from "@/components/ui/DetailRow";
import { BlockedState } from "@/components/ui/State";
import { invoicesOf, isOverdue } from "@/lib/billing/invoices";
import { getConfig, getStanding, listPlans, listUsage } from "@/lib/billing/store";
import { ACTIVE_DAYS, averageActive, AVERAGE_OVER, INVOICE_STATUS, money, rangeWords, READ_ONLY_MEANS, standingWords } from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { formatCount, formatDayWithYear } from "@/lib/format";
import { holds } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { getSession } from "@/lib/session";
import { dayFromIso, isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Billing" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function OperatorBillingPage() {
  const session = await getSession();
  if (!session) return null;
  if (session.org.kind !== "operator" || !holds(session.member.roles, "billing.read")) {
    return <BlockedState title="Billing is for the operator's admins">Where the operator stands with Londa, and its invoices. Ask an operator admin.</BlockedState>;
  }
  const now = getClock().now();
  const today = isoOfDay(localDayOf(now));
  const [standing, config, usage, invoices] = await Promise.all([getStanding(session.org.id), getConfig(), listUsage(session.org.id, 3), invoicesOf(session.org.id)]);
  // The plans and their prices are shown only when the platform owner has switched that on.
  const plans = config.plansShown ? (await listPlans()).filter((p) => p.status === "live") : [];
  const average = averageActive(usage);
  const owed = invoices.filter((i) => i.status === "issued");
  return (
    <>
      <section className={`${PANEL} flex flex-col gap-2 px-5 py-4`} aria-label="Where you stand" data-testid="billing-standing" data-stage={standing?.stage ?? "none"}>
        <h2 className="text-[17px] font-semibold">{standingWords(standing, now)}</h2>
        {standing?.stage === "pilot" ? (
          <p className="max-w-[720px] text-ink-2">
            When the pilot ends Londa becomes read-only until terms are agreed with Londa. {READ_ONLY_MEANS} To carry on without a break, or
            to ask for more time, speak to your contact at Londa{config.details.email ? ` or write to ${config.details.email}` : ""}.
          </p>
        ) : null}
        {standing?.stage === "read_only" ? (
          <p className="max-w-[720px] text-ink-2">
            {READ_ONLY_MEANS} To carry on, speak to your contact at Londa{config.details.email ? ` or write to ${config.details.email}` : ""}.
          </p>
        ) : null}
        {!standing ? <p className="max-w-[720px] text-ink-2">Londa has set no pilot and no price for {session.org.name}. Nothing is owed.</p> : null}
        {standing?.stage === "paying" ? (
          <p className="max-w-[720px] text-ink-2" data-testid="billing-owed">
            {owed.length === 0 ? "Nothing is owed." : `${money(owed.reduce((sum, i) => sum + i.totalCents, 0))} is owed on ${owed.length === 1 ? "1 invoice" : `${owed.length} invoices`}.`}
          </p>
        ) : null}
      </section>

      <section className={PANEL} aria-label="Invoices">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Invoices</h2>
          <p className="text-[13px] text-ink-2">Paid by EFT. Each invoice carries the bank details and the reference to use.</p>
        </div>
        {invoices.length === 0 ? (
          <p className="px-5 py-3 text-ink-2" data-testid="no-invoices">No invoice has been issued to {session.org.name}.</p>
        ) : (
          <table className="ltable" data-testid="my-invoices">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">For</th>
                <th scope="col">To pay</th>
                <th scope="col">Stands</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <GoRow key={i.id} href={`/billing/invoices/${i.id}`} data-status={i.status}>
                  <td data-lead>
                    <Link href={`/billing/invoices/${i.id}`} className="font-mono font-medium text-blue hover:text-blue-press">
                      {i.number}
                    </Link>
                  </td>
                  <td data-label="For">{i.period ? (parseMonth(i.period)?.label ?? i.period) : (i.lines[0]?.text ?? "")}</td>
                  <td data-label="To pay" className="font-mono">{money(i.totalCents)}</td>
                  <td data-label="Stands" data-long className={isOverdue(i, today) ? "font-medium" : ""}>
                    {i.status === "paid" && i.paidDay
                      ? `Paid ${formatDayWithYear(dayFromIso(i.paidDay))}`
                      : isOverdue(i, today)
                        ? `Late: was to be paid by ${formatDayWithYear(dayFromIso(i.dueDay!))}`
                        : i.status === "issued" && i.dueDay
                          ? `To be paid by ${formatDayWithYear(dayFromIso(i.dueDay))}`
                          : INVOICE_STATUS[i.status]}
                  </td>
                </GoRow>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${PANEL} flex flex-col gap-1 px-5 py-4`} aria-label="Active players" data-testid="my-usage">
        <h2 className="text-[15px] font-semibold">Active players</h2>
        {average ? (
          <p>
            <span className="font-mono">{formatCount(average.players)}</span>, the average of {average.over === 1 ? "the 1 month" : `the ${average.over} months`} counted.{" "}
            <span className="text-ink-2">{usage.map((u) => `${parseMonth(u.month)?.label ?? u.month}: ${formatCount(u.activePlayers)}`).join(". ")}.</span>
          </p>
        ) : (
          <p className="text-ink-2">Not counted yet. Londa counts a month once it has ended.</p>
        )}
        <p className="text-[13px] text-ink-2">
          A player is active in a month when they placed a bet in the {ACTIVE_DAYS} days to its end, counted from your own files. Londa&apos;s
          own staff see this number and never a player. The average goes over the newest {AVERAGE_OVER} months.
        </p>
      </section>

      {plans.length > 0 ? (
        <section className={PANEL} aria-label="Plans" data-testid="my-plans">
          <div className="border-b border-rule px-5 pt-4 pb-3.5">
            <h2 className="text-[15px] font-semibold">Plans</h2>
            <p className="text-[13px] text-ink-2">One flat price a month, by active players. What {session.org.name} pays is what was agreed with Londa.</p>
          </div>
          <table className="ltable">
            <thead>
              <tr>
                <th scope="col">Plan</th>
                <th scope="col">Active players</th>
                <th scope="col">A month, before VAT</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} data-plan={p.name}>
                  <td data-lead className="font-medium">
                    {p.name}
                    {standing?.planId === p.id && standing.stage === "paying" ? <span className="ml-2 text-[12px] text-ink-3">Yours</span> : null}
                  </td>
                  <td data-label="Active players">{rangeWords(p)}</td>
                  <td data-label="A month, before VAT" className="font-mono">{money(p.monthlyCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
