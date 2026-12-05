"use client";

import { addStepAction, recordBreachAction } from "@/app/(app)/platform/breaches/actions";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function RecordBreachButton({ operators, now }: { operators: Array<{ id: string; name: string }>; now: string }) {
  return (
    <ActionDialog
      action={recordBreachAction}
      button="Record a breach"
      buttonVariant="primary"
      title="Record a breach"
      description="Write it down now, with what is known. An entry is never removed, and everything done about it is added to it afterwards."
      save="Record it"
      working="Recording"
      testId="record-breach"
    >
      <TextField label="A short name" name="title" required autoComplete="off" maxLength={120} />
      <TextArea label="What happened · required" name="what" maxLength={4000} hint="As far as is known now." />
      <TextArea label="What information was reached · required" name="dataKinds" maxLength={2000} hint="For example: player codes with deposit amounts for one week; staff email addresses." />
      <TextField label="Found on · South African time" name="foundAt" type="datetime-local" required max={now} />
      <TextField label="How it was found" name="foundHow" required autoComplete="off" maxLength={500} />
      <TextField label="How many people" name="people" required autoComplete="off" maxLength={200} hint="A number, or: not yet known." />
      <fieldset className="flex flex-col">
        <legend className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">Operators whose records were or may have been reached</legend>
        {operators.length === 0 ? <p className="py-2 text-ink-2">There is no operator yet.</p> : operators.map((o) => <Checkbox key={o.id} name="operator" value={o.id} label={o.name} />)}
      </fieldset>
    </ActionDialog>
  );
}

export function AddStepButton({ id, steps, now }: { id: string; steps: Array<{ value: string; label: string }>; now: string }) {
  return (
    <ActionDialog
      action={addStepAction}
      fields={{ id }}
      button="Record what was done"
      buttonVariant="primary"
      title="Record what was done"
      description="Added to the entry and never changed afterwards."
      save="Record it"
      working="Recording"
      testId="add-step"
    >
      <Select label="What was done" name="kind" options={steps} placeholder="Choose" testId="step-kind" />
      <TextField label="Done on · South African time" name="doneAt" type="datetime-local" required max={now} />
      <TextArea label="By whom, and how it is known · required" name="note" maxLength={4000} />
    </ActionDialog>
  );
}
