import Link from "next/link";
import { GoRow } from "@/components/ui/DetailRow";
import { BuyerButton, DraftInvoiceButton, ExtendPilotButton, ReadOnlyButton, SetPayingButton, StartPilotButton } from "@/components/admin/BillingControls";
import { invoicesOf, isOverdue } from "@/lib/billing/invoices";
import { getConfig, getStanding, listPlans, listUsage } from "@/lib/billing/store";
import { averageActive, BUYER_FIELDS, INVOICE_STATUS, lastDayOf, missingBuyer, money, monthAfter, planFor, standingWords } from "@/lib/billing/words";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { monthBefore, monthOfDay, parseMonth } from "@/lib/pack/month";
import { dayFromIso, isoOfDay, localDayOf } from "@/lib/week";

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const ROW = "grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[200px_minmax(0,1fr)] rail:gap-4";

/** One operator's pilot, terms and invoices, on its page in the platform console. Counts and money only. */
export async function OperatorBilling({ op, now }: { op: { id: string; name: string; status: string }; now: Date }) {
  const [standing, config, plans, usage, invoices] = await Promise.all([getStanding(op.id), getConfig(), listPlans(), listUsage(op.id, 3), invoicesOf(op.id)]);
  const today = localDayOf(now);
  const todayIso = isoOfDay(today);
  const closed = op.status === "closed";
  const average = averageActive(usage);
  const fits = average ? planFor(plans, average.players) : null;
  const plan = standing?.planId ? plans.find((p) => p.id === standing.planId) : null;
  const onPilot = standing?.stage === "pilot";
  const pilotOver = standing?.stage === "read_only" && standing.pilotEndsAt !== null && standing.monthlyCents === null;
  const choosable = plans.filter((p) => p.status === "live" || p.status === "draft" || p.id === standing?.planId).map((p) => ({ value: p.id, label: `${p.name}: ${money(p.monthlyCents)} a month${p.status === "draft" ? " (draft)" : ""}` }));
  const thisMonth = monthOfDay(today);
  const months = [thisMonth, monthAfter(thisMonth.id)!, monthBefore(today)].map((m) => ({ value: m.id, label: m.label }));
  const lacking = missingBuyer(standing?.buyer ?? {});
  return (
    <section className={PANEL} aria-label="Pilot and billing" id="billing" data-testid="operator-billing" data-stage={standing?.stage ?? "none"}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 pt-4 pb-3.5">
        <div>
          <h3 className="text-[15px] font-semibold">Pilot and billing</h3>
          <p className={`text-[14px] ${standing?.stage === "read_only" ? "font-medium" : "text-ink-2"}`} data-testid="billing-standing">
            {standingWords(standing, now)}
          </p>
        </div>
        {closed ? null : (
          <span className="flex flex-wrap gap-2">
            {!standing ? <StartPilotButton id={op.id} name={op.name} today={todayIso} days={config.pilotDays} /> : null}
            {standing && (onPilot || pilotOver) && standing.pilotEndsAt ? (
              <ExtendPilotButton id={op.id} last={isoOfDay(Math.max(lastDayOf(standing.pilotEndsAt), today) + (pilotOver ? 14 : 0))} ended={pilotOver} />
            ) : null}
            <SetPayingButton
              id={op.id}
              name={op.name}
              plans={choosable}
              terms={
                standing?.monthlyCents != null
                  ? { plan: standing.planId ?? "none", monthly: String(standing.monthlyCents / 100), discount: standing.discountPercent ? String(standing.discountPercent) : "", until: standing.discountUntil ?? "", setup: standing.setupFeeCents ? String(standing.setupFeeCents / 100) : "" }
                  : undefined
              }
            />
            <ReadOnlyButton
              id={op.id}
              name={op.name}
              readOnly={standing?.stage === "read_only"}
              restoresTo={
                standing?.monthlyCents != null
                  ? "It goes back to paying, on the terms agreed."
                  : "It has no terms agreed, so it will work in full with no end date until you set some. To give it more pilot time instead, use Give the pilot more time."
              }
            />
          </span>
        )}
      </div>
      <dl>
        {standing?.pilotStartedAt && standing.pilotEndsAt ? (
          <div className={ROW}>
            <dt className="text-[13px] text-ink-3">Pilot</dt>
            <dd data-testid="pilot-dates">
              {formatDayWithYear(localDayOf(standing.pilotStartedAt))} to the end of {formatDayWithYear(lastDayOf(standing.pilotEndsAt))}.
              {onPilot ? <span className="mt-0.5 block text-[13px] text-ink-2">Its admins are reminded 14, 7 and 1 days before. When it ends Londa makes it read-only, and tells you.</span> : null}
            </dd>
          </div>
        ) : null}
        <div className={ROW}>
          <dt className="text-[13px] text-ink-3">Terms</dt>
          <dd data-testid="billing-terms">
            {standing?.monthlyCents != null ? (
              <>
                <span className="font-mono">{money(standing.monthlyCents)}</span> a month before VAT{plan ? `, on the ${plan.name} plan` : ", a price of its own"}
                {standing.discountPercent ? `, less ${standing.discountPercent}%${standing.discountUntil ? ` to ${parseMonth(standing.discountUntil)?.label ?? standing.discountUntil}` : ""}` : ""}
                {standing.setupFeeCents ? `, and a setup fee of ${money(standing.setupFeeCents)} once` : ""}.
              </>
            ) : (
              <span className="text-ink-2">None agreed.</span>
            )}
            {standing ? <span className="mt-0.5 block text-[13px] text-ink-2">Last changed by {standing.changedBy}, {formatDateTime(standing.changedAt)}.</span> : null}
          </dd>
        </div>
        <div className={ROW}>
          <dt className="text-[13px] text-ink-3">Active players</dt>
          <dd data-testid="billing-usage">
            {average ? (
              <>
                <span className="font-mono">{formatCount(average.players)}</span>, the average of {average.over === 1 ? "the 1 month" : `the ${average.over} months`} counted
                {fits ? `. That is the ${fits.name} plan` : ""}.
                <span className="mt-0.5 block text-[13px] text-ink-2">
                  {usage.map((u) => `${parseMonth(u.month)?.label ?? u.month}: ${formatCount(u.activePlayers)}`).join(". ")}. Counted by Londa from the operator&apos;s own files: a number, never a player.
                </span>
              </>
            ) : (
              <span className="text-ink-2">Not counted yet. Londa counts a month once it has ended and the operator has bets on file.</span>
            )}
          </dd>
        </div>
        {standing ? (
          <div className={ROW}>
            <dt className="text-[13px] text-ink-3">Who is invoiced</dt>
            <dd className="flex flex-wrap items-start justify-between gap-3">
              <span data-testid="billing-buyer">
                {standing.buyer.legalName ? (
                  <>
                    {standing.buyer.legalName}
                    <span className="mt-0.5 block text-[13px] whitespace-pre-line text-ink-2">{[standing.buyer.address, standing.buyer.vatNumber ? `VAT number: ${standing.buyer.vatNumber}` : "", standing.buyer.email].filter(Boolean).join("\n")}</span>
                  </>
                ) : null}
                {lacking.length > 0 ? <span className="block text-ink-2">Needed before an invoice can be issued: {lacking.join(", ")}.</span> : null}
              </span>
              {closed ? null : <BuyerButton id={op.id} name={op.name} fields={BUYER_FIELDS} buyer={standing.buyer} />}
            </dd>
          </div>
        ) : null}
      </dl>
      {standing ? (
        <div className="border-t border-rule">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
            <h4 className="text-[14px] font-semibold">Invoices</h4>
            {closed ? null : <DraftInvoiceButton id={op.id} months={standing.monthlyCents != null ? months : []} />}
          </div>
          {invoices.length === 0 ? (
            <p className="px-5 pb-4 text-ink-2">None yet.</p>
          ) : (
            <table className="ltable" data-testid="operator-invoices">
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
                  <GoRow key={i.id} href={`/platform/billing/invoices/${i.id}`} data-status={i.status}>
                    <td data-lead>
                      <Link href={`/platform/billing/invoices/${i.id}`} className="font-mono font-medium text-blue hover:text-blue-press">
                        {i.number ?? "Draft"}
                      </Link>
                    </td>
                    <td data-label="For">{i.period ? (parseMonth(i.period)?.label ?? i.period) : (i.lines[0]?.text ?? "No lines yet")}</td>
                    <td data-label="To pay" className="font-mono">{money(i.totalCents)}</td>
                    <td data-label="Stands" data-long className={isOverdue(i, todayIso) ? "font-medium" : ""}>
                      {i.status === "paid" && i.paidDay
                        ? `Paid ${formatDayWithYear(dayFromIso(i.paidDay))}`
                        : isOverdue(i, todayIso)
                          ? `Late: was due ${formatDayWithYear(dayFromIso(i.dueDay!))}`
                          : i.status === "issued" && i.dueDay
                            ? `Due ${formatDayWithYear(dayFromIso(i.dueDay))}`
                            : INVOICE_STATUS[i.status]}
                    </td>
                  </GoRow>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </section>
  );
}
