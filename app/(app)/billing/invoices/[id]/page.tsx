import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/admin/BillingControls";
import { InvoiceSheet } from "@/components/billing/InvoiceSheet";
import { BlockedState } from "@/components/ui/State";
import { logAccess } from "@/lib/audit/logAccess";
import { getInvoice, isOverdue } from "@/lib/billing/invoices";
import { getClock } from "@/lib/clock";
import { holds } from "@/lib/guard/roles";
import { isId } from "@/lib/ids";
import { getSession } from "@/lib/session";
import { isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Invoice" };

export default async function OperatorInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return null;
  if (session.org.kind !== "operator" || !holds(session.member.roles, "billing.read")) {
    return <BlockedState title="Invoices are for the operator's admins">Ask an operator admin.</BlockedState>;
  }
  const id = (await params).id;
  // The database gives an operator only its own invoices, and never a draft.
  const invoice = isId(id) ? await getInvoice(id) : null;
  if (!invoice || invoice.orgId !== session.org.id || invoice.status === "draft") {
    return (
      <BlockedState title="No such invoice" action={<Link href="/billing" className="text-blue underline underline-offset-2">Billing</Link>}>
        Nothing here has that address.
      </BlockedState>
    );
  }
  await logAccess({ orgId: session.org.id, actor: session.member, action: "invoice.opened", subject: { type: "invoice", id: invoice.number! }, reason: `Invoice ${invoice.number} was opened.` });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-col gap-1">
          <Link href="/billing" className="self-start text-[13px] text-blue underline underline-offset-2">
            Billing
          </Link>
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Invoice {invoice.number}</h2>
        </div>
        <PrintButton />
      </div>
      <InvoiceSheet invoice={invoice} seller={invoice.seller ?? {}} buyer={invoice.buyer ?? {}} operator={session.org.name} overdue={isOverdue(invoice, isoOfDay(localDayOf(getClock().now())))} />
    </>
  );
}
