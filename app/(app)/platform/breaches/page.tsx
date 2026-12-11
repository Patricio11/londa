import type { Metadata } from "next";
import { GoRow } from "@/components/ui/DetailRow";
import Link from "next/link";
import { RecordBreachButton } from "@/components/admin/BreachControls";
import { EmptyState } from "@/components/ui/State";
import { listBreaches, STATUS_LABEL } from "@/lib/breach/breaches";
import { getClock } from "@/lib/clock";
import { formatDateTime } from "@/lib/format";
import { listOperators } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Breach register" };

/** "2026-12-03T08:00", in South African time: the latest a form's day-and-time field may hold. */
const formNow = (): string => new Date(getClock().now().getTime() + 2 * 3600_000).toISOString().slice(0, 16);

export default async function BreachesPage() {
  const page = await platformPage("platform.breaches", "The breach register");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const [breaches, operators] = await Promise.all([listBreaches(), listOperators()]);
  const open = breaches.filter((b) => b.status !== "closed").length;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-[720px] text-ink-2">
          Every time personal information was, or may have been, reached by someone who should not have. Record it as soon as it is
          suspected: the bookmakers concerned must be told at once, and they tell the Information Regulator and the people
          concerned. An entry is never removed.
        </p>
        <RecordBreachButton operators={operators.map((o) => ({ id: o.id, name: o.name }))} now={formNow()} />
      </div>
      <p className="text-[13px] text-ink-2" data-testid="breaches-count">
        <span className="font-mono text-ink">{breaches.length}</span> {breaches.length === 1 ? "entry" : "entries"},{" "}
        <span className="font-mono text-ink">{open}</span> not closed.
      </p>
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Breaches">
        {breaches.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState>Nothing has been recorded. That is the register working, not a gap in it.</EmptyState>
          </div>
        ) : (
          <table className="ltable" data-testid="breaches-table">
            <thead>
              <tr>
                <th scope="col">Entry</th>
                <th scope="col">State</th>
                <th scope="col">Found</th>
                <th scope="col">Operators</th>
                <th scope="col">People</th>
              </tr>
            </thead>
            <tbody>
              {breaches.map((b) => (
                <GoRow key={b.id} href={`/platform/breaches/${b.id}`} data-breach={b.ref} data-status={b.status}>
                  <td data-lead>
                    <Link href={`/platform/breaches/${b.id}`} className="font-medium text-blue hover:text-blue-press">
                      <span className="font-mono text-[13px]">{b.ref}</span> {b.title}
                    </Link>
                  </td>
                  <td data-label="State" className={b.status === "closed" ? "" : "font-medium"}>{STATUS_LABEL[b.status]}</td>
                  <td data-label="Found">{formatDateTime(b.foundAt)}</td>
                  <td data-label="Operators">{b.operators.map((o) => o.name).join(", ") || <span className="text-ink-3">None named</span>}</td>
                  <td data-label="People">{b.people}</td>
                </GoRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
