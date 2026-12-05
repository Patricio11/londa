"use client";

import { useState } from "react";
import {
  changeDraftAction, draftInvoiceAction, extendPilotAction, issueInvoiceAction, makeReadOnlyAction, markPaidAction, markUnpaidAction, removeDraftAction, restoreAction, saveBuyerAction, saveLondaAction,
  savePlanAction, setPayingAction, showPlansAction, startPilotAction, voidInvoiceAction,
} from "@/app/(app)/platform/billing/actions";
import { ActionDialog, ActionForm } from "@/components/admin/ActionDialog";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

interface Field {
  id: string;
  label: string;
  hint: string;
  needed: boolean;
}

// ---- Londa's own details -----------------------------------------------------------------------

export function LondaForm({ fields, details, pilotDays, termsDays, vat }: { fields: readonly Field[]; details: Record<string, string>; pilotDays: number; termsDays: number | null; vat: string }) {
  const company = fields.filter((f) => !f.id.startsWith("bank"));
  const bank = fields.filter((f) => f.id.startsWith("bank"));
  const group = (title: string, list: readonly Field[]) => (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 text-[15px] font-semibold">{title}</legend>
      <div className="grid gap-4 rail:grid-cols-2">
        {list.map((f) => (
          <TextField key={f.id} label={f.needed ? f.label : `${f.label} · optional`} name={f.id} defaultValue={details[f.id] ?? ""} hint={f.hint || undefined} autoComplete="off" maxLength={300} />
        ))}
      </div>
    </fieldset>
  );
  return (
    <ActionForm action={saveLondaAction} label="Save Londa's details" working="Saving" variant="primary" testId="save-londa">
      <div className="flex w-full max-w-[760px] flex-col gap-7">
        {group("The company", company)}
        {group("Where an EFT is paid", bank)}
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-[15px] font-semibold">Pilots and invoices</legend>
          <div className="grid gap-4 rail:grid-cols-3">
            <TextField label="Days a pilot runs" name="pilotDays" inputMode="numeric" defaultValue={String(pilotDays)} hint="The starting value when you start a pilot. Each pilot can be given its own." />
            <TextField label="Days to pay" name="termsDays" inputMode="numeric" defaultValue={termsDays === null ? "" : String(termsDays)} hint="From the day an invoice is issued. Needed before the first invoice." />
            <TextField label="VAT, percent" name="vat" inputMode="decimal" defaultValue={vat} hint="Charged only while a VAT number is filled in above." />
          </div>
        </fieldset>
      </div>
    </ActionForm>
  );
}

// ---- Plans -------------------------------------------------------------------------------------

const PLAN_STATUS = [
  { value: "draft", label: "Draft: only you see it" },
  { value: "live", label: "Live: can be agreed and shown" },
  { value: "retired", label: "Retired: kept for the record" },
];

export function PlanButton({ plan }: { plan?: { id: string; name: string; from: string; to: string; monthly: string; status: string } }) {
  return (
    <ActionDialog
      action={savePlanAction}
      fields={plan ? { id: plan.id } : {}}
      button={plan ? "Change" : "Add a plan"}
      title={plan ? `Change ${plan.name}` : "Add a plan"}
      description="A plan is a range of active players and one price a month. An operator already on agreed terms keeps the price agreed with it: changing a plan changes nothing it pays."
      save={plan ? "Save the plan" : "Add the plan"}
      testId={plan ? `change-plan-${plan.name.toLowerCase()}` : "add-plan"}
    >
      <TextField label="Name" name="name" required autoComplete="off" defaultValue={plan?.name ?? ""} maxLength={40} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Active players, from" name="from" inputMode="numeric" required defaultValue={plan?.from ?? ""} hint="Nought for the smallest plan." />
        <TextField label="Up to" name="to" inputMode="numeric" defaultValue={plan?.to ?? ""} hint="Empty: no upper end. The next plan starts here." />
      </div>
      <TextField label="A month, in rands, before VAT" name="monthly" inputMode="decimal" required defaultValue={plan?.monthly ?? ""} />
      <Select label="Standing" name="status" options={PLAN_STATUS} defaultValue={plan?.status ?? "draft"} testId="plan-status" />
    </ActionDialog>
  );
}

export function ShowPlansButton({ shown }: { shown: boolean }) {
  return shown ? (
    <ActionForm action={showPlansAction} fields={{ shown: "no" }} label="Hide the plans from operators" working="Hiding" testId="hide-plans" />
  ) : (
    <ActionDialog
      action={showPlansAction}
      fields={{ shown: "yes" }}
      button="Show the plans to operators"
      title="Show the plans to operators"
      description="Every operator's admin will see the live plans and their prices on the Billing page. Drafts and retired plans are never shown. You can hide them again at any time."
      save="Show them"
      working="Showing"
      testId="show-plans"
    >
      <p className="text-[14px] text-ink-2">Through a pilot it is usual to leave them hidden and to agree a price in person.</p>
    </ActionDialog>
  );
}

// ---- An operator's pilot and terms -------------------------------------------------------------

export function StartPilotButton({ id, name, today, days }: { id: string; name: string; today: string; days: number }) {
  return (
    <ActionDialog
      action={startPilotAction}
      fields={{ id }}
      button="Start the pilot"
      buttonVariant="primary"
      title={`Start the pilot at ${name}`}
      description="Free of charge for the days you give. Its admins are reminded 14, 7 and 1 days before it ends. When it ends Londa becomes read-only for them, until you give more time or agree terms. Nothing is ever deleted."
      save="Start the pilot"
      working="Starting"
      testId="start-pilot"
    >
      <div className="grid grid-cols-2 gap-4">
        <TextField label="First day" name="first" type="date" required defaultValue={today} />
        <TextField label="Days" name="days" inputMode="numeric" required defaultValue={String(days)} />
      </div>
    </ActionDialog>
  );
}

export function ExtendPilotButton({ id, last, ended }: { id: string; last: string; ended: boolean }) {
  return (
    <ActionDialog
      action={extendPilotAction}
      fields={{ id }}
      button={ended ? "Give the pilot more time" : "Change the pilot's last day"}
      buttonVariant={ended ? "primary" : "secondary"}
      title={ended ? "Give the pilot more time" : "Change the pilot's last day"}
      description={ended ? "The operator works in full again until the end of the day you choose." : "Later for more time, or sooner. The reminders start again from the new day."}
      save="Save the new last day"
      testId="extend-pilot"
    >
      <TextField label="New last day" name="last" type="date" required defaultValue={last} />
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}

export function SetPayingButton({ id, name, plans, terms }: { id: string; name: string; plans: Array<{ value: string; label: string }>; terms?: { plan: string; monthly: string; discount: string; until: string; setup: string } }) {
  return (
    <ActionDialog
      action={setPayingAction}
      fields={{ id }}
      button={terms ? "Change the terms" : "Agree terms"}
      buttonVariant={terms ? "secondary" : "primary"}
      title={terms ? `Change the terms with ${name}` : `Agree terms with ${name}`}
      description="What it pays a month from here, by EFT against an invoice. A pilot ends, and a read-only operator works in full again. Invoices already issued are not changed."
      save="Save the terms"
      testId="set-paying"
    >
      <Select label="Plan" name="plan" options={[...plans, { value: "none", label: "No plan: a price of its own" }]} defaultValue={terms?.plan ?? plans[0]?.value ?? "none"} testId="terms-plan" />
      <TextField label="A month, in rands, before VAT" name="monthly" inputMode="decimal" defaultValue={terms?.monthly ?? ""} hint="Empty: the plan's own price." />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Discount, percent · optional" name="discount" inputMode="numeric" defaultValue={terms?.discount ?? ""} />
        <TextField label="Its last month · optional" name="until" type="month" defaultValue={terms?.until ?? ""} hint="Empty: no end." />
      </div>
      <TextField label="Setup fee, in rands, once · optional" name="setup" inputMode="decimal" defaultValue={terms?.setup ?? ""} hint="Goes on the first invoice." />
      <TextArea label="What was agreed, and with whom · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}

export function ReadOnlyButton({ id, name, readOnly, restoresTo }: { id: string; name: string; readOnly: boolean; restoresTo: string }) {
  return readOnly ? (
    <ActionDialog action={restoreAction} fields={{ id }} button="Let it work in full again" title={`Let ${name} work in full again`} description={restoresTo} save="Restore" working="Restoring" testId="restore-operator">
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  ) : (
    <ActionDialog
      action={makeReadOnlyAction}
      fields={{ id }}
      button="Make read-only"
      title={`Make ${name} read-only`}
      description="Its staff still sign in, read everything and download their evidence and audit log, and their systems are still told whether a player may be promoted to. Nothing new comes in or goes out. Nothing is deleted."
      save="Make read-only"
      testId="make-read-only"
    >
      <TextArea label="Why · required" name="note" maxLength={1000} hint="Its staff read this on every screen." />
    </ActionDialog>
  );
}

export function BuyerButton({ id, name, fields, buyer }: { id: string; name: string; fields: readonly Field[]; buyer: Record<string, string> }) {
  return (
    <ActionDialog action={saveBuyerAction} fields={{ id }} button="Who is invoiced" title={`Who Londa invoices at ${name}`} description="As it should read on an invoice. An invoice already issued keeps what it was issued with." save="Save" testId="save-buyer">
      {fields.map((f) => (
        <TextField key={f.id} label={f.needed ? f.label : `${f.label} · optional`} name={f.id} defaultValue={buyer[f.id] ?? ""} hint={f.hint || undefined} autoComplete="off" maxLength={300} />
      ))}
    </ActionDialog>
  );
}

// ---- Invoices ----------------------------------------------------------------------------------

export function DraftInvoiceButton({ id, months, primary }: { id: string; months: Array<{ value: string; label: string }>; primary?: boolean }) {
  return (
    <ActionDialog
      action={draftInvoiceAction}
      fields={{ id }}
      button="Draw up an invoice"
      buttonVariant={primary ? "primary" : "secondary"}
      title="Draw up an invoice"
      description="A draft, from the terms agreed. You read it and change it before it is issued. The operator sees nothing until then."
      save="Draw it up"
      working="Drawing up"
      testId="draft-invoice"
    >
      <Select label="For" name="period" options={[...months, { value: "none", label: "Something else: start with no lines" }]} defaultValue={months[0]?.value ?? "none"} testId="invoice-period" />
    </ActionDialog>
  );
}

export function DraftLinesForm({ invoice, lines }: { invoice: string; lines: Array<{ text: string; amount: string }> }) {
  const [rows, setRows] = useState(Math.min(8, Math.max(lines.length + 1, 3)));
  return (
    <ActionForm action={changeDraftAction} fields={{ invoice }} label="Save the lines" working="Saving" testId="save-lines">
      <div className="flex w-full flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_130px] gap-3">
            <TextField label={`Line ${i + 1}`} labelHidden={i > 0} name={`text${i}`} defaultValue={lines[i]?.text ?? ""} maxLength={160} autoComplete="off" placeholder="What it is for" />
            <TextField label={i === 0 ? "Rands" : `Rands, line ${i + 1}`} labelHidden={i > 0} name={`amount${i}`} defaultValue={lines[i]?.amount ?? ""} inputMode="decimal" autoComplete="off" className="text-right" />
          </div>
        ))}
        <p className="text-[13px] text-ink-2">Before VAT. A discount is typed with a minus. An empty line is left out.</p>
        {rows < 8 ? (
          <div>
            <Button size="sm" variant="quiet" onClick={() => setRows(rows + 1)} data-testid="add-line">
              Add a line
            </Button>
          </div>
        ) : null}
      </div>
    </ActionForm>
  );
}

export function IssueButton({ invoice, due, total, operator }: { invoice: string; due: string; total: string; operator: string }) {
  return (
    <ActionDialog
      action={issueInvoiceAction}
      fields={{ invoice }}
      button="Issue the invoice"
      buttonVariant="primary"
      title={`Issue this invoice to ${operator}`}
      description={`${total}. It takes the next invoice number, and Londa's details and the operator's are written onto it as they are now. After this it cannot be changed, only paid or made void. The operator's admins are told by email.`}
      save="Issue it"
      working="Issuing"
      testId="issue-invoice"
    >
      <TextField label="Last day to pay" name="due" type="date" required defaultValue={due} />
    </ActionDialog>
  );
}

export function RemoveDraftButton({ invoice }: { invoice: string }) {
  return (
    <ActionDialog action={removeDraftAction} fields={{ invoice }} button="Throw the draft away" buttonVariant="quiet" title="Throw this draft away" description="It was never issued and has no number. Nothing of it is kept but a line in Londa's audit log." save="Throw it away" testId="remove-draft">
      <p className="text-[14px] text-ink-2">The operator never saw it.</p>
    </ActionDialog>
  );
}

export function PaidButton({ invoice, number, today }: { invoice: string; number: string; today: string }) {
  return (
    <ActionDialog action={markPaidAction} fields={{ invoice }} button="Record the payment" buttonVariant="primary" title={`Record the payment of ${number}`} description="Once the money shows on Londa's bank statement. The operator sees the invoice as paid." save="Record it" testId="mark-paid">
      <TextField label="The day the money arrived" name="paid" type="date" required defaultValue={today} />
      <TextArea label="What the statement showed · required" name="note" maxLength={300} hint="The reference and the amount." />
    </ActionDialog>
  );
}

export function UnpaidButton({ invoice, number }: { invoice: string; number: string }) {
  return (
    <ActionDialog action={markUnpaidAction} fields={{ invoice }} button="Take the payment back" buttonVariant="quiet" title={`Take back the payment of ${number}`} description="For a payment recorded against the wrong invoice. The audit log keeps both the record and its taking back." save="Take it back" testId="mark-unpaid">
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}

export function VoidButton({ invoice, number }: { invoice: string; number: string }) {
  return (
    <ActionDialog action={voidInvoiceAction} fields={{ invoice }} button="Make it void" title={`Make ${number} void`} description="It is not to be paid. It stays on the record with its number, which is never used again. To correct an invoice, make it void and draw up another." save="Make it void" testId="void-invoice">
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this on the invoice." />
    </ActionDialog>
  );
}

/** Opens the browser's own print sheet, where the invoice can be printed or saved as a PDF. */
export function PrintButton() {
  return (
    <Button size="sm" variant="secondary" onClick={() => window.print()} data-testid="print-invoice">
      Print, or save as a PDF
    </Button>
  );
}
