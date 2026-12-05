import type { Metadata } from "next";
import { PlanButton, ShowPlansButton } from "@/components/admin/BillingControls";
import { BillingTabs } from "@/components/billing/BillingTabs";
import { allStandings, getConfig, listPlans } from "@/lib/billing/store";
import { ACTIVE_DAYS, AVERAGE_OVER, money, PLAN_STATUS, planTrouble, rangeWords } from "@/lib/billing/words";
import { formatCount } from "@/lib/format";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Plans" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function PlansPage() {
  const page = await platformPage("platform.billing", "Plans and billing");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const [plans, config, standings] = await Promise.all([listPlans(), getConfig(), allStandings()]);
  const on = (id: string) => [...standings.values()].filter((s) => s.planId === id && s.stage !== "pilot").length;
  const live = plans.filter((p) => p.status === "live");
  const trouble = planTrouble(plans);
  return (
    <>
      <div className="flex flex-col gap-4">
        <BillingTabs current="plans" />
        <p className="max-w-[720px] text-ink-2">
          One flat price a month for a range of active players. A player is active in a month when they placed a bet in the {ACTIVE_DAYS} days
          to its end, and a plan goes by the average of the newest {AVERAGE_OVER} months. The prices here are yours to set: nothing is
          charged from this table by itself, and each operator pays what was agreed with it.
        </p>
      </div>

      <section className={`${PANEL} flex flex-wrap items-center justify-between gap-4 px-5 py-4`} aria-label="Whether operators see the plans" data-testid="plans-shown" data-shown={config.plansShown ? "yes" : "no"}>
        <div className="flex max-w-[620px] flex-col gap-1">
          <h2 className="text-[15px] font-semibold">{config.plansShown ? "Operators see the plans" : "The plans are hidden from operators"}</h2>
          <p className="text-[13px] text-ink-2">
            {config.plansShown
              ? `Every operator's admin sees the ${live.length === 1 ? "1 live plan" : `${formatCount(live.length)} live plans`} and ${live.length === 1 ? "its price" : "their prices"} on the Billing page.`
              : "No operator sees a plan or a price anywhere in Londa. Their Billing page shows where they stand and their invoices, and nothing else."}
          </p>
        </div>
        <ShowPlansButton shown={config.plansShown} />
      </section>

      <section className={PANEL} aria-label="Plans">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Plans</h2>
          <PlanButton />
        </div>
        {trouble.length > 0 ? <p role="alert" className="border-b border-rule bg-sheet-2 px-5 py-3 font-medium">{trouble.join(" ")}</p> : null}
        {plans.length === 0 ? (
          <p className="px-5 py-3 text-ink-2">No plan yet.</p>
        ) : (
          <table className="ltable" data-testid="plans-table">
            <thead>
              <tr>
                <th scope="col">Plan</th>
                <th scope="col">Active players</th>
                <th scope="col">A month, before VAT</th>
                <th scope="col">Standing</th>
                <th scope="col">Operators on it</th>
                <th scope="col"><span className="sr-only">Change</span></th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} data-plan={p.name} data-status={p.status}>
                  <td data-lead className="font-medium">{p.name}</td>
                  <td data-label="Active players">{rangeWords(p)}</td>
                  <td data-label="A month, before VAT" className="font-mono">{money(p.monthlyCents)}</td>
                  <td data-label="Standing" className={p.status === "live" ? "font-medium" : "text-ink-2"}>{PLAN_STATUS[p.status]}</td>
                  <td data-label="Operators on it" className="font-mono">{formatCount(on(p.id))}</td>
                  <td>
                    <PlanButton plan={{ id: p.id, name: p.name, from: String(p.minPlayers), to: p.maxPlayers === null ? "" : String(p.maxPlayers), monthly: String(p.monthlyCents / 100), status: p.status }} />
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
