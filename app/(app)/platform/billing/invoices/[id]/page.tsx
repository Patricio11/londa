import type { Metadata } from "next";
import Link from "next/link";
import { DraftLinesForm, IssueButton, PaidButton, PrintButton, RemoveDraftButton, UnpaidButton, VoidButton } from "@/components/admin/BillingControls";
import { InvoiceSheet } from "@/components/billing/InvoiceSheet";
import { BlockedState } from "@/components/ui/State";
import { getInvoice, isOverdue } from "@/lib/billing/invoices";
import { getConfig, getStanding } from "@/lib/billing/store";
import { isVatRegistered, missingBuyer, missingToInvoice, money, sumsOf } from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { isId } from "@/lib/ids";
import { getOperator } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";
import { isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Invoice" };

export default async function PlatformInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const page = await platformPage("platform.billing", "Plans and billing");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const id = (await params).id;
  const found = isId(id) ? await getInvoice(id) : null;
  const op = found ? await getOperator(found.orgId) : null;
  if (!found || !op) {
    return (
      <BlockedState title="No such invoice" action={<Link href="/platform/billing" className="text-blue underline underline-offset-2">Billing</Link>}>
        Nothing on Londa has that address. A draft that was thrown away is gone.
      </BlockedState>
    );
  }
  const now = getClock().now();
  const today = localDayOf(now);
  const [config, standing] = await Promise.all([getConfig(), getStanding(op.id)]);
  const kept = found;
  const draft = kept.status === "draft";
  // A draft is shown with the sums it would be issued with today: VAT as Londa stands now.
  const invoice = draft ? { ...kept, ...sumsOf(kept.lines, config.vatBp, isVatRegistered(config)) } : kept;
  // An issued invoice shows what was written onto it. A draft shows both sides as they are now.
  const seller = invoice.seller ?? config.details;
  const buyer = invoice.buyer ?? standing?.buyer ?? {};
  const blockers = draft ? [...missingToInvoice(config).map((m) => `Londa's details: ${m}`), ...missingBuyer(buyer).map((m) => `Who is invoiced: ${m}`)] : [];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-col gap-1">
          <Link href={`/platform/operators/${op.id}#billing`} className="self-start text-[13px] text-blue underline underline-offset-2">
            {op.name}
          </Link>
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{invoice.number ? `Invoice ${invoice.number}` : "Draft invoice"}</h2>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {draft ? (
            <>
              <RemoveDraftButton invoice={invoice.id} />
              {blockers.length === 0 && invoice.totalCents > 0 ? (
                <IssueButton invoice={invoice.id} due={isoOfDay(today + (config.termsDays ?? 0))} total={money(invoice.totalCents)} operator={op.name} />
              ) : null}
            </>
          ) : (
            <PrintButton />
          )}
          {invoice.status === "issued" ? (
            <>
              <VoidButton invoice={invoice.id} number={invoice.number!} />
              <PaidButton invoice={invoice.id} number={invoice.number!} today={isoOfDay(today)} />
            </>
          ) : null}
          {invoice.status === "paid" ? <UnpaidButton invoice={invoice.id} number={invoice.number!} /> : null}
        </div>
      </div>

      {draft && (blockers.length > 0 || invoice.totalCents <= 0) ? (
        <section className="rounded-panel border border-rule-strong bg-sheet-2 px-5 py-4 print:hidden" data-testid="issue-blockers">
          <h3 className="font-semibold">It cannot be issued yet</h3>
          <ul className="mt-1 list-disc pl-5 text-[14px]">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
            {invoice.totalCents <= 0 ? <li>It has nothing to pay. Add a line below.</li> : null}
          </ul>
          <p className="mt-2 text-[13px] text-ink-2">
            <Link href="/platform/billing/londa" className="text-blue underline underline-offset-2">Londa&apos;s details</Link>, and{" "}
            <Link href={`/platform/operators/${op.id}#billing`} className="text-blue underline underline-offset-2">who is invoiced at {op.name}</Link>.
          </p>
        </section>
      ) : null}

      <InvoiceSheet invoice={invoice} seller={seller} buyer={buyer} operator={op.name} overdue={isOverdue(invoice, isoOfDay(today))} />

      {draft ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-5 print:hidden" aria-label="The lines">
          <h3 className="mb-3 text-[15px] font-semibold">The lines</h3>
          <DraftLinesForm invoice={invoice.id} lines={invoice.lines.map((l) => ({ text: l.text, amount: (l.cents / 100).toFixed(2) }))} />
        </section>
      ) : (
        <p className="text-[13px] text-ink-2 print:hidden" data-testid="invoice-record">
          Drawn up by {invoice.createdBy}
          {invoice.issuedBy ? `, issued by ${invoice.issuedBy}` : ""}
          {invoice.paidBy ? `, payment recorded by ${invoice.paidBy}` : ""}. An issued invoice is never changed: the database refuses.
        </p>
      )}
    </>
  );
}
