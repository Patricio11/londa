import type { Metadata } from "next";
import { GoRow } from "@/components/ui/DetailRow";
import Link from "next/link";
import { BillingTabs } from "@/components/billing/BillingTabs";
import { EmptyState } from "@/components/ui/State";
import { allInvoices, isOverdue } from "@/lib/billing/invoices";
import { allStandings, allUsage, getConfig, listPlans } from "@/lib/billing/store";
import { averageActive, daysLeft, daysWords, INVOICE_STATUS, lastDayOf, missingToInvoice, money, planFor, STAGE_WORDS } from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { formatCount, formatDayWithYear } from "@/lib/format";
import { monthOfDay, parseMonth } from "@/lib/pack/month";
import { listOperators } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";
import { dayFromIso, isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Billing" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function BillingPage() {
  const page = await platformPage("platform.billing", "Plans and billing");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const now = getClock().now();
  const today = isoOfDay(localDayOf(now));
  const month = monthOfDay(localDayOf(now));
  const [operators, standings, usage, invoices, plans, config] = await Promise.all([listOperators(), allStandings(), allUsage(), allInvoices(), listPlans(), getConfig()]);
  const open = operators.filter((o) => o.status !== "closed");
  const nameOf = new Map(operators.map((o) => [o.id, o.name]));
  const missing = missingToInvoice(config);

  // What waits for the owner, said in a line each.
  const needs: Array<{ key: string; href: string; text: string }> = [];
  if (missing.length > 0) needs.push({ key: "londa", href: "/platform/billing/londa", text: `Londa's own details are not complete, so no invoice can be issued. Still needed: ${missing.join(", ")}.` });
  for (const o of open) {
    const s = standings.get(o.id);
    const href = `/platform/operators/${o.id}#billing`;
    if (!s) continue;
    if (s.stage === "pilot" && s.pilotEndsAt) {
      const left = daysLeft(s.pilotEndsAt, now);
      if (left <= 14) needs.push({ key: `p${o.id}`, href, text: `${o.name}: the pilot ends on ${formatDayWithYear(lastDayOf(s.pilotEndsAt))}, in ${daysWords(left)}. Give it more time or agree terms, or it becomes read-only.` });
    }
    if (s.stage === "read_only") needs.push({ key: `r${o.id}`, href, text: `${o.name} is read-only. ${s.readOnlyReason ?? ""}` });
    if (s.stage === "paying" && !invoices.some((i) => i.orgId === o.id && i.period === month.id && i.status !== "void")) {
      needs.push({ key: `i${o.id}`, href, text: `${o.name}: no invoice has been drawn up for ${month.label}.` });
    }
  }
  for (const i of invoices) {
    const href = `/platform/billing/invoices/${i.id}`;
    if (i.status === "draft") needs.push({ key: i.id, href, text: `${nameOf.get(i.orgId) ?? "An operator"}: a draft invoice for ${money(i.totalCents)} has not been issued.` });
    else if (isOverdue(i, today)) needs.push({ key: i.id, href, text: `${nameOf.get(i.orgId) ?? "An operator"}: invoice ${i.number} for ${money(i.totalCents)} was to be paid by ${formatDayWithYear(dayFromIso(i.dueDay!))} and is not marked paid.` });
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <BillingTabs current="operators" />
        <p className="max-w-[720px] text-ink-2">
          Where each operator stands with Londa: on its pilot, paying, or read-only. A pilot is started, given more time and ended on the
          operator&apos;s own page. This console shows counts and money, never a player.
        </p>
      </div>

      <section className={PANEL} aria-label="Waiting for you" data-testid="billing-needs">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Waiting for you</h2>
        </div>
        {needs.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">Nothing. No pilot is about to end, no invoice is late and none waits to be drawn up or issued.</p>
        ) : (
          <ul>
            {needs.map((n) => (
              <li key={n.key} className="border-b border-rule px-5 py-3 last:border-b-0">
                <Link href={n.href} className="text-blue underline underline-offset-2 hover:text-blue-press">
                  {n.text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Operators">
        {open.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState>No operator yet.</EmptyState>
          </div>
        ) : (
          <table className="ltable" data-testid="billing-operators">
            <thead>
              <tr>
                <th scope="col">Operator</th>
                <th scope="col">Stands</th>
                <th scope="col">Terms</th>
                <th scope="col">Active players</th>
                <th scope="col">Owed</th>
              </tr>
            </thead>
            <tbody>
              {open.map((o) => {
                const s = standings.get(o.id) ?? null;
                const average = averageActive(usage.get(o.id) ?? []);
                const fits = average ? planFor(plans, average.players) : null;
                const owed = invoices.filter((i) => i.orgId === o.id && i.status === "issued");
                const late = owed.filter((i) => isOverdue(i, today)).length;
                return (
                  <GoRow key={o.id} href={`/platform/operators/${o.id}#billing`} data-operator={o.name} data-stage={s?.stage ?? "none"}>
                    <td data-lead>
                      <Link href={`/platform/operators/${o.id}#billing`} className="font-medium text-blue hover:text-blue-press">
                        {o.name}
                      </Link>
                      {o.isSample ? <span className="ml-2 text-[12px] text-ink-3">Sample</span> : null}
                    </td>
                    <td data-label="Stands" data-long>
                      <span className={s?.stage === "read_only" ? "font-medium" : ""}>{s ? STAGE_WORDS[s.stage] : "No terms set"}</span>
                      {s?.stage === "pilot" && s.pilotEndsAt ? (
                        <span className="block text-[12px] text-ink-3">
                          To {formatDayWithYear(lastDayOf(s.pilotEndsAt))}, {daysWords(daysLeft(s.pilotEndsAt, now))} to go
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Terms">
                      {s?.monthlyCents != null ? (
                        <>
                          <span className="font-mono">{money(s.monthlyCents)}</span>
                          <span className="block text-[12px] text-ink-3">
                            a month before VAT{s.discountPercent ? `, less ${s.discountPercent}%${s.discountUntil ? ` to ${parseMonth(s.discountUntil)?.label ?? s.discountUntil}` : ""}` : ""}
                          </span>
                        </>
                      ) : (
                        <span className="text-ink-3">None</span>
                      )}
                    </td>
                    <td data-label="Active players">
                      {average ? (
                        <>
                          <span className="font-mono">{formatCount(average.players)}</span>
                          <span className="block text-[12px] text-ink-3">
                            average of {average.over === 1 ? "1 month" : `${average.over} months`}
                            {fits ? `: ${fits.name}` : ""}
                          </span>
                        </>
                      ) : (
                        <span className="text-ink-3">Not counted yet</span>
                      )}
                    </td>
                    <td data-label="Owed">
                      {owed.length === 0 ? (
                        <span className="text-ink-3">Nothing</span>
                      ) : (
                        <>
                          <span className="font-mono">{money(owed.reduce((sum, i) => sum + i.totalCents, 0))}</span>
                          {late > 0 ? <span className="block text-[12px] font-medium">{late === 1 ? "1 invoice is late" : `${late} invoices are late`}</span> : null}
                        </>
                      )}
                    </td>
                  </GoRow>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className={PANEL} aria-label="Invoices">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Invoices</h2>
          <p className="text-[13px] text-ink-2">Newest first. An invoice is drawn up on the operator&apos;s page.</p>
        </div>
        {invoices.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">No invoice has been drawn up yet.</p>
        ) : (
          <table className="ltable" data-testid="billing-invoices">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Operator</th>
                <th scope="col">For</th>
                <th scope="col">To pay</th>
                <th scope="col">Stands</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id} data-status={i.status}>
                  <td data-lead>
                    <Link href={`/platform/billing/invoices/${i.id}`} className="font-mono font-medium text-blue hover:text-blue-press">
                      {i.number ?? "Draft"}
                    </Link>
                  </td>
                  <td data-label="Operator">{nameOf.get(i.orgId) ?? "An operator that left"}</td>
                  <td data-label="For">{i.period ? (parseMonth(i.period)?.label ?? i.period) : (i.lines[0]?.text ?? "No lines yet")}</td>
                  <td data-label="To pay" className="font-mono">{money(i.totalCents)}</td>
                  <td data-label="Stands" data-long className={isOverdue(i, today) ? "font-medium" : ""}>
                    {i.status === "paid" && i.paidDay
                      ? `Paid ${formatDayWithYear(dayFromIso(i.paidDay))}`
                      : isOverdue(i, today)
                        ? `Late: was due ${formatDayWithYear(dayFromIso(i.dueDay!))}`
                        : i.status === "issued" && i.dueDay
                          ? `Due ${formatDayWithYear(dayFromIso(i.dueDay))}`
                          : INVOICE_STATUS[i.status]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
