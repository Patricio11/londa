import type { Metadata } from "next";
import { GoRow } from "@/components/ui/DetailRow";
import Link from "next/link";
import { CreateOperatorButton } from "@/components/admin/PlatformControls";
import { EmptyState } from "@/components/ui/State";
import { formatCount, formatDateTime } from "@/lib/format";
import { listOperators, PROVINCES, STATUS_WORDS } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Operators" };

export default async function OperatorsPage() {
  const page = await platformPage("platform.operators", "Operators");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const operators = await listOperators();
  const waiting = operators.filter((o) => o.status === "pending").length;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-[720px] text-ink-2">
          Every operator on Londa. One opens once you have checked its provincial licence and recorded the check. This console shows
          an operator&apos;s staff and licence, never its players.
        </p>
        <CreateOperatorButton provinces={PROVINCES} />
      </div>
      <p className="text-[13px] text-ink-2" data-testid="operators-count">
        <span className="font-mono text-ink">{formatCount(operators.length)}</span> {operators.length === 1 ? "operator" : "operators"},{" "}
        <span className="font-mono text-ink">{formatCount(waiting)}</span> waiting for the licence check.
      </p>
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Operators">
        {operators.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState>No operator yet. Add one when its licence number and its first operator admin&apos;s email are to hand.</EmptyState>
          </div>
        ) : (
          <table className="ltable" data-testid="operators-table">
            <thead>
              <tr>
                <th scope="col">Operator</th>
                <th scope="col">Status</th>
                <th scope="col">Licence</th>
                <th scope="col">Staff</th>
                <th scope="col">Added</th>
              </tr>
            </thead>
            <tbody>
              {operators.map((o) => (
                <GoRow key={o.id} href={`/platform/operators/${o.id}`} data-operator={o.name} data-status={o.status}>
                  <td data-lead>
                    <Link href={`/platform/operators/${o.id}`} className="font-medium text-blue hover:text-blue-press">
                      {o.name}
                    </Link>
                    {o.isSample ? <span className="ml-2 text-[12px] text-ink-3">Sample</span> : null}
                  </td>
                  <td data-label="Status" className={o.status === "active" ? "" : "font-medium"}>{STATUS_WORDS[o.status] ?? o.status}</td>
                  <td data-label="Licence">
                    <span className="font-mono text-[13px]">{o.licenceNumber}</span>
                    <span className="block text-[12px] text-ink-3">{[o.licensingBoard, o.province].filter(Boolean).join(", ")}</span>
                  </td>
                  <td data-label="Staff" className="font-mono">{formatCount(o.staff)}</td>
                  <td data-label="Added" className="font-mono text-[13px]">{formatDateTime(o.createdAt)}</td>
                </GoRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
