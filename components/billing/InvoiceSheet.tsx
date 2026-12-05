import type { Invoice } from "@/lib/billing/invoices";
import { BUYER_FIELDS, INVOICE_STATUS, LONDA_FIELDS, money, percentWords } from "@/lib/billing/words";
import { formatDayWithYear } from "@/lib/format";
import { dayFromIso, localDayOf } from "@/lib/week";

const day = (iso: string) => formatDayWithYear(dayFromIso(iso));
const label = (fields: ReadonlyArray<{ id: string; label: string }>, id: string) => fields.find((f) => f.id === id)?.label ?? id;

function Party({ title, name, rows }: { title: string; name: string; rows: Array<[string, string | undefined]> }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">{title}</p>
      <p className="font-semibold">{name}</p>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <p key={k} className="text-[13px] whitespace-pre-line text-ink-2">
          {k ? `${k}: ` : ""}
          {v}
        </p>
      ))}
    </div>
  );
}

/**
 * The invoice as a document: the same sheet for the platform owner and for the operator, and the
 * one that prints. An issued invoice shows the details written onto it the day it was issued. A
 * draft shows them as they are now, and says it is a draft.
 */
export function InvoiceSheet({ invoice, seller, buyer, operator, overdue }: { invoice: Invoice; seller: Record<string, string>; buyer: Record<string, string>; operator: string; overdue: boolean }) {
  const taxed = invoice.vatBp > 0 && Boolean(seller.vatNumber);
  const draft = invoice.status === "draft";
  return (
    <article className="flex flex-col gap-7 rounded-panel border border-rule bg-sheet px-5 py-6 rail:px-9 rail:py-8 print:border-0 print:p-0" data-testid="invoice-sheet" data-status={invoice.status}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{taxed ? "Tax invoice" : "Invoice"}</h2>
          <p className="font-mono text-[15px]" data-testid="invoice-number">{invoice.number ?? "No number yet"}</p>
        </div>
        <div className="text-right">
          <p className="font-medium" data-testid="invoice-status">
            {invoice.status === "paid" && invoice.paidDay ? `Paid on ${day(invoice.paidDay)}` : overdue ? "Issued, not paid, and past its last day to pay" : INVOICE_STATUS[invoice.status]}
          </p>
          {draft ? <p className="text-[13px] text-ink-2">Not issued. The operator does not see it.</p> : null}
          {invoice.issuedAt ? <p className="text-[13px] text-ink-2">Issued {formatDayWithYear(localDayOf(invoice.issuedAt))}</p> : null}
          {invoice.dueDay && invoice.status === "issued" ? <p className="text-[13px] text-ink-2">To be paid by {day(invoice.dueDay)}</p> : null}
        </div>
      </header>

      {invoice.status === "void" ? (
        <p className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium" data-testid="invoice-void">
          This invoice is void and is not to be paid. {invoice.voidReason}
        </p>
      ) : null}

      <div className="grid gap-6 rail:grid-cols-2">
        <Party
          title="From"
          name={seller.legalName ?? "Londa: company name not filled in yet"}
          rows={[
            ["", seller.address],
            [label(LONDA_FIELDS, "registration"), seller.registration],
            [label(LONDA_FIELDS, "vatNumber"), seller.vatNumber],
            ["", seller.email],
            ["", seller.phone],
          ]}
        />
        <Party
          title="To"
          name={buyer.legalName ?? operator}
          rows={[
            ["", buyer.address],
            [label(BUYER_FIELDS, "registration"), buyer.registration],
            [label(BUYER_FIELDS, "vatNumber"), buyer.vatNumber],
          ]}
        />
      </div>

      <table className="w-full border-collapse text-[14px]" data-testid="invoice-lines">
        <thead>
          <tr className="border-b border-rule-strong text-left text-[12px] tracking-[0.04em] text-ink-3 uppercase">
            <th scope="col" className="py-2 font-medium">For</th>
            <th scope="col" className="py-2 text-right font-medium">Rands</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.length === 0 ? (
            <tr>
              <td colSpan={2} className="border-b border-rule py-3 text-ink-2">No lines yet.</td>
            </tr>
          ) : (
            invoice.lines.map((l, i) => (
              <tr key={i} className="border-b border-rule">
                <td className="py-2.5 pr-4">{l.text}</td>
                <td className="py-2.5 text-right font-mono whitespace-nowrap">{money(l.cents)}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          {taxed ? (
            <>
              <tr>
                <td className="pt-3 pr-4 text-right text-ink-2">Before VAT</td>
                <td className="pt-3 text-right font-mono whitespace-nowrap">{money(invoice.subtotalCents)}</td>
              </tr>
              <tr>
                <td className="py-1 pr-4 text-right text-ink-2">VAT at {percentWords(invoice.vatBp)}</td>
                <td className="py-1 text-right font-mono whitespace-nowrap" data-testid="invoice-vat">{money(invoice.vatCents)}</td>
              </tr>
            </>
          ) : null}
          <tr>
            <td className="pt-2 pr-4 text-right font-semibold">To pay</td>
            <td className="pt-2 text-right font-mono text-[17px] font-semibold whitespace-nowrap" data-testid="invoice-total">{money(invoice.totalCents)}</td>
          </tr>
          {taxed ? null : (
            <tr>
              <td colSpan={2} className="pt-1 text-right text-[13px] text-ink-2">No VAT is charged.</td>
            </tr>
          )}
        </tfoot>
      </table>

      {invoice.status === "void" ? null : (
        <section className="flex flex-col gap-2 border-t border-rule pt-5" aria-label="How to pay" data-testid="invoice-pay">
          <h3 className="text-[15px] font-semibold">{invoice.status === "paid" ? "Paid by EFT" : "Pay by EFT"}</h3>
          {seller.bankAccount ? (
            <dl className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-4 gap-y-1 text-[14px]">
              <dt className="text-ink-3">Bank</dt>
              <dd>{seller.bankName}</dd>
              <dt className="text-ink-3">Account holder</dt>
              <dd>{seller.bankHolder}</dd>
              <dt className="text-ink-3">Account number</dt>
              <dd className="font-mono">{seller.bankAccount}</dd>
              <dt className="text-ink-3">Branch code</dt>
              <dd className="font-mono">{seller.bankBranch}</dd>
              {seller.bankType ? (
                <>
                  <dt className="text-ink-3">Account type</dt>
                  <dd>{seller.bankType}</dd>
                </>
              ) : null}
              <dt className="text-ink-3">Reference</dt>
              <dd className="font-mono font-semibold" data-testid="invoice-reference">{invoice.number ?? "The invoice number, once issued"}</dd>
            </dl>
          ) : (
            <p className="text-ink-2">Londa&apos;s bank details are not filled in yet.</p>
          )}
          {invoice.status === "paid" && invoice.paidNote ? <p className="text-[13px] text-ink-2">On the statement: {invoice.paidNote}</p> : null}
        </section>
      )}
    </article>
  );
}
