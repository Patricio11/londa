"use client";

import { useActionState, useState } from "react";
import { makeKeyAction, revokeKeyAction, saveWeeklyAction, type RhythmState } from "@/app/(app)/settings/rhythm-actions";
import { ActionDialog, Done, Problem } from "@/components/admin/ActionDialog";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { Switch } from "@/components/ui/Switch";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";
import { sendWith } from "@/lib/send-form";

const START: RhythmState = {};

/** Whether the Monday email goes out, and when. Nothing changes until Save. */
export function WeeklyForm({ on, at }: { on: boolean; at: string }) {
  const [state, submit, pending] = useActionState<RhythmState, FormData>(saveWeeklyAction, START);
  const [next, setNext] = useState(on);
  return (
    <form onSubmit={sendWith(submit)} className="flex flex-col items-start gap-3" data-testid="weekly-form">
      <HiddenField name="on" value={String(next)} />
      <Switch label="The Monday email" checked={next} onChange={setNext} testId="weekly-switch" />
      {next ? <TextField label="On Mondays at" name="at" type="time" defaultValue={at} className="w-[140px]" hint="South African time." data-testid="weekly-at" /> : <HiddenField name="at" value={at} />}
      <Button type="submit" size="sm" variant="primary" disabled={pending} aria-busy={pending} data-testid="save-weekly">
        {pending ? "Saving" : "Save"}
      </Button>
      <Problem state={state} />
      <Done state={state} />
    </form>
  );
}

/**
 * Makes a key and shows it once. The dialog stays open, with the key, until the person says they
 * have it: there is no second chance to read it.
 */
export function MakeKeyButton() {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState<RhythmState, FormData>(makeKeyAction, START);
  const [openedWith, setOpenedWith] = useState<RhythmState>(START);
  const shown = state === openedWith ? START : state;
  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        setOpen(to);
        if (to) setOpenedWith(state);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="primary" data-testid="make-key">
          Make a key
        </Button>
      </DialogTrigger>
      <DialogContent
        title={shown.key ? "The key, this once" : "Make a key"}
        description={
          shown.key
            ? "Copy all of it into the system that will use it, now. Londa has not kept it and cannot show it again. If it is lost, revoke it and make another."
            : "One key for each system that asks Londa, so each can be stopped by itself and each one's questions are told apart in the audit log."
        }
      >
        {shown.key ? (
          <div className="flex flex-col gap-4">
            <TextArea label="Key" readOnly rows={3} value={shown.key} spellCheck={false} className="font-mono" data-testid="new-key" onFocus={(e) => e.currentTarget.select()} />
            <div className="flex justify-end">
              <Button
                variant="primary"
                onClick={() => {
                  setOpen(false);
                  setOpenedWith(state);
                }}
                data-testid="key-kept"
              >
                I have saved it
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
            <TextField label="The system that will use it" name="name" autoComplete="off" placeholder="CRM" maxLength={60} hint="Its questions are written to the audit log under this name." />
            <Problem state={open ? shown : {}} />
            <div className="flex justify-end gap-2">
              <Button variant="quiet" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={pending} aria-busy={pending} data-testid="make-key-save">
                {pending ? "Making" : "Make the key"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RevokeKeyButton({ id, name }: { id: string; name: string }) {
  return (
    <ActionDialog
      action={revokeKeyAction}
      fields={{ id }}
      button="Revoke"
      title={`Revoke the key for ${name}`}
      description="It stops working at once and cannot be brought back. A system still using it is refused, and each refusal is written to the audit log."
      save="Revoke the key"
      working="Revoking"
      testId="revoke-key"
    >
      <TextField label="Why" name="note" autoComplete="off" hint="A few words: replaced, no longer used, may have been seen by someone else." />
    </ActionDialog>
  );
}
