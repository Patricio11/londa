"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { sendWith } from "@/lib/send-form";

export interface ActState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const START: ActState = {};

export function Problem({ state }: { state: ActState }) {
  return state.error ? (
    <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
      {state.error}
    </p>
  ) : null;
}

export function Done({ state }: { state: ActState }) {
  return state.done ? (
    <p role="status" className="text-[13px] text-ink-2" data-testid="action-done">
      {state.done}
    </p>
  ) : null;
}

/** A button that opens a dialog holding a form. The form goes to a server action; the dialog closes when it is done. */
export function ActionDialog({
  action,
  fields = {},
  button,
  buttonVariant = "secondary",
  title,
  description,
  save,
  working = "Saving",
  testId,
  children,
}: {
  action: (state: ActState, form: FormData) => Promise<ActState>;
  fields?: Record<string, string>;
  button: string;
  buttonVariant?: "primary" | "secondary" | "quiet";
  title: string;
  description?: string;
  save: string;
  working?: string;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, START);
  // The answer as it was when the dialog last opened: only a newer one is shown.
  const [openedWith, setOpenedWith] = useState<ActState>(START);
  const [seen, setSeen] = useState<ActState>(START);
  if (state !== seen) {
    setSeen(state);
    if (state.ok) setOpen(false);
  }
  const shown = state === openedWith ? START : state;
  return (
    <div className="flex flex-col items-start gap-1">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setOpenedWith(state);
        }}
      >
        <DialogTrigger asChild>
          <Button size="sm" variant={buttonVariant} data-testid={testId}>
            {button}
          </Button>
        </DialogTrigger>
        <DialogContent title={title} description={description}>
          <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
            {Object.entries(fields).map(([name, value]) => (
              <HiddenField key={name} name={name} value={value} />
            ))}
            {children}
            <Problem state={open ? shown : START} />
            <div className="flex justify-end gap-2">
              <Button variant="quiet" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={pending} aria-busy={pending}>
                {pending ? working : save}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {!open ? <Done state={shown} /> : null}
    </div>
  );
}

/** A form with one button, sent to a server action, with its answer below it. */
export function ActionForm({
  action,
  fields = {},
  children,
  label,
  working,
  variant = "secondary",
  testId,
}: {
  action: (state: ActState, form: FormData) => Promise<ActState>;
  fields?: Record<string, string>;
  children?: ReactNode;
  label: string;
  working: string;
  variant?: "primary" | "secondary" | "quiet";
  testId: string;
}) {
  const [state, submit, pending] = useActionState(action, START);
  return (
    <form onSubmit={sendWith(submit)} className="flex flex-col items-start gap-3">
      {Object.entries(fields).map(([name, value]) => (
        <HiddenField key={name} name={name} value={value} />
      ))}
      {children}
      <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending} data-testid={testId}>
        {pending ? working : label}
      </Button>
      <Problem state={state} />
      <Done state={state} />
    </form>
  );
}
