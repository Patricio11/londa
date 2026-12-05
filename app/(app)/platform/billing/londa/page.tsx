import type { Metadata } from "next";
import { LondaForm } from "@/components/admin/BillingControls";
import { BillingTabs } from "@/components/billing/BillingTabs";
import { getConfig } from "@/lib/billing/store";
import { isVatRegistered, LONDA_FIELDS, missingToInvoice } from "@/lib/billing/words";
import { formatDateTime } from "@/lib/format";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Londa's details" };

export default async function LondaDetailsPage() {
  const page = await platformPage("platform.billing", "Plans and billing");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const config = await getConfig();
  const missing = missingToInvoice(config);
  return (
    <>
      <div className="flex flex-col gap-4">
        <BillingTabs current="londa" />
        <p className="max-w-[720px] text-ink-2">
          Who Londa is on an invoice, and where an operator pays. Nothing here is written into the product: it is as you type it. An
          invoice carries these details as they were on the day it was issued, so changing them here changes no invoice already out.
        </p>
      </div>
      <p className="font-medium" data-testid="londa-state">
        {missing.length === 0
          ? `Complete. Londa can issue invoices${isVatRegistered(config) ? ", with VAT" : ", with no VAT while no VAT number is filled in"}.`
          : `Not complete. Before an invoice can be issued: ${missing.join(", ")}.`}
        {config.updatedAt ? <span className="block text-[13px] font-normal text-ink-2">Last saved by {config.updatedBy}, {formatDateTime(config.updatedAt)}.</span> : null}
      </p>
      <section className="rounded-panel border border-rule bg-sheet px-5 py-5" aria-label="Londa's details">
        <LondaForm fields={LONDA_FIELDS} details={config.details} pilotDays={config.pilotDays} termsDays={config.termsDays} vat={String(config.vatBp / 100)} />
      </section>
    </>
  );
}
