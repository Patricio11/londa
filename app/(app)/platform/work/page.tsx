import type { Metadata } from "next";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { CheckConnectorsNowButton, CheckRhythmNowButton } from "@/components/admin/ConnectorSetup";
import { getClock } from "@/lib/clock";
import { formatCount, formatDateTime } from "@/lib/format";
import { platformWork, WORK_KIND, WORK_STATUS } from "@/lib/platform/figures";
import { listOperators } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Background work" };

const DAYS = 14;

export default async function WorkPage() {
  const page = await platformPage("platform.operators", "Background work");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const [work, operators] = await Promise.all([platformWork(getClock().now(), DAYS), listOperators()]);
  const nameOf = new Map(operators.map((o) => [o.id, o.name]));
  const open = work.filter((w) => w.status === "queued" || w.status === "running");
  const failed = work.filter((w) => w.status === "failed");
  const rest = work.filter((w) => w.status === "done");
  const ordered = [...open, ...failed, ...rest].slice(0, 200);
  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        The long work Londa does away from the screen, for every operator: reading and writing files, the player model, scoring a
        week, deleting rows past a period, an exit. Everything waiting or under way, and the last {DAYS} days. Work that failed is run
        again by the operator, from the screen that started it, or by you on support access.
      </p>
      <p className="text-[13px] text-ink-2" data-testid="work-count">
        <span className="font-mono text-ink">{formatCount(open.length)}</span> waiting or under way,{" "}
        <span className="font-mono text-ink">{formatCount(failed.length)}</span> failed,{" "}
        <span className="font-mono text-ink">{formatCount(rest.length)}</span> done.
      </p>
      <div className="flex flex-col gap-1">
        <CheckConnectorsNowButton />
        <p className="text-[13px] text-ink-2">Every minute Londa asks of each connector whether a look is due and whether files that were due are missing. This asks now.</p>
      </div>
      <div className="flex flex-col gap-1">
        <CheckRhythmNowButton />
        <p className="text-[13px] text-ink-2">Every minute Londa also asks, for each operator, whether a day&apos;s audit seal is to be written down, whether last month&apos;s evidence pack is to be generated, and whether Monday&apos;s email is due. This asks now.</p>
      </div>
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Background work">
        {ordered.length === 0 ? (
          <p className="px-5 py-3.5 text-ink-2">No background work in the last {DAYS} days.</p>
        ) : (
          <table className="ltable" data-testid="work-table">
            <thead>
              <tr>
                <th scope="col">Work</th>
                <th scope="col">Operator</th>
                <th scope="col">State</th>
                <th scope="col">Asked by</th>
                <th scope="col">Asked</th>
                <th scope="col">Ended</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {ordered.map((w) => (
                <DetailRow
                  key={w.id}
                  data-status={w.status}
                  kind="Background work"
                  title={WORK_KIND[w.kind] ?? w.kind}
                  description={`For ${nameOf.get(w.orgId) ?? "Londa"}, asked by ${w.by}.`}
                  tone={w.status === "failed" ? "protect" : "plain"}
                  stamp={<Stamp tone={w.status === "failed" ? "protect" : "plain"}>{WORK_STATUS[w.status] ?? w.status}</Stamp>}
                  opens={`Details of ${WORK_KIND[w.kind] ?? w.kind} for ${nameOf.get(w.orgId) ?? "Londa"}`}
                  detail={
                    <>
                      <Facts
                        rows={[
                          ["Operator", nameOf.get(w.orgId) ?? "Londa"],
                          ["State", WORK_STATUS[w.status] ?? w.status],
                          ["Started", w.attempts > 1 ? `${w.attempts} times` : "Once"],
                          ["Step", w.status === "done" || w.status === "failed" ? null : w.step],
                          ["What failed", w.status === "failed" ? <span key="e" className="font-medium">{w.error}</span> : null],
                          ["Asked by", w.by],
                          ["Asked", <span key="a" className="font-mono text-[13px]">{formatDateTime(w.createdAt)}</span>],
                          ["Ended", w.finishedAt ? <span key="f" className="font-mono text-[13px]">{formatDateTime(w.finishedAt)}</span> : "Not yet"],
                        ]}
                      />
                      <FactsNote>
                        {w.status === "failed"
                          ? "Work that failed is started again by the operator, from the screen that asked for it, or by you on support access."
                          : "This screen only reads. Work is asked for from the operator's own screens."}
                      </FactsNote>
                    </>
                  }
                >
                  <td data-lead className="font-medium">{WORK_KIND[w.kind] ?? w.kind}</td>
                  <td data-label="Operator">{nameOf.get(w.orgId) ?? "Londa"}</td>
                  <td data-label="State">
                    <span className={w.status === "failed" ? "font-medium" : ""}>{WORK_STATUS[w.status] ?? w.status}</span>
                    {w.attempts > 1 ? <span className="ml-1 text-[12px] text-ink-3">started {w.attempts} times</span> : null}
                    <span className="block text-[13px] text-ink-2">{w.status === "failed" ? w.error : w.status === "done" ? null : w.step}</span>
                  </td>
                  <td data-label="Asked by">{w.by}</td>
                  <td data-label="Asked" className="font-mono text-[13px]">{formatDateTime(w.createdAt)}</td>
                  <td data-label="Ended" className="font-mono text-[13px]">{w.finishedAt ? formatDateTime(w.finishedAt) : <span className="text-ink-3">Not yet</span>}</td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
