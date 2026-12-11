import type { Metadata } from "next";
import { GoRow } from "@/components/ui/DetailRow";
import Link from "next/link";
import { PilotTabs } from "@/components/pilot/PilotTabs";
import { EmptyState } from "@/components/ui/State";
import { standingWords } from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { formatDateTime } from "@/lib/format";
import { listTemplates } from "@/lib/import/templates";
import { loadLanguages } from "@/lib/messages/store";
import { loadPilot } from "@/lib/pilot/load";
import { getOperator, listOperators } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Pilots" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function PilotsPage() {
  const page = await platformPage("platform.operators", "Pilots");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const now = getClock().now();
  const [listed, templates, languages] = await Promise.all([listOperators(), listTemplates(), loadLanguages()]);
  const rows = [];
  for (const o of listed.filter((x) => x.status !== "closed")) {
    const op = await getOperator(o.id);
    if (op) rows.push({ op, pilot: await loadPilot(op, { templates, languages }) });
  }
  return (
    <>
      <div className="flex flex-col gap-4">
        <PilotTabs current="pilots" />
        <p className="max-w-[720px] text-ink-2">
          Where each operator&apos;s pilot stands, step by step. A step is done when what it asks for is on record: nothing here is ticked by
          hand. A pilot is started and given more time on the operator&apos;s own page. Counts only, never a player.
        </p>
      </div>
      <section className={PANEL} aria-label="Pilots">
        {rows.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState>No operator yet.</EmptyState>
          </div>
        ) : (
          <table className="ltable" data-testid="pilots">
            <thead>
              <tr>
                <th scope="col">Operator</th>
                <th scope="col">Stands</th>
                <th scope="col">Steps done</th>
                <th scope="col">Next</th>
                <th scope="col">Counted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ op, pilot }) => {
                const done = pilot.steps.filter((s) => s.state === "done").length;
                const next = pilot.steps.find((s) => s.state !== "done");
                return (
                  <GoRow key={op.id} href={`/platform/operators/${op.id}/pilot`} data-operator={op.name} data-done={done}>
                    <td data-lead>
                      <Link href={`/platform/operators/${op.id}/pilot`} className="font-medium text-blue hover:text-blue-press">
                        {op.name}
                      </Link>
                      {op.isSample ? <span className="ml-2 text-[12px] text-ink-3">Sample</span> : null}
                    </td>
                    <td data-label="Stands" data-long>{standingWords(pilot.standing, now)}</td>
                    <td data-label="Steps done" className="font-mono">
                      {done} of {pilot.steps.length}
                    </td>
                    <td data-label="Next" data-long>{next ? next.title : <span className="text-ink-2">Every step is done</span>}</td>
                    <td data-label="Counted">{pilot.countedAt ? formatDateTime(pilot.countedAt) : <span className="text-ink-3">Not yet</span>}</td>
                  </GoRow>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
