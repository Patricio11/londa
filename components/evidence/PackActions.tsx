"use client";

import { useActionState, useState } from "react";
import { generatePackAction, type PackState, signPackAction } from "@/app/(app)/evidence/actions";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";

const START: PackState = {};

function Problem({ state }: { state: PackState }) {
  return state.error ? (
    <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
      {state.error}
    </p>
  ) : null;
}

export function GeneratePackButton({ month }: { month: string }) {
  const [state, action, pending] = useActionState(generatePackAction, START);
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <HiddenField name="month" value={month} />
      <Button type="submit" variant="primary" disabled={pending} data-testid="generate-pack">
        {pending ? "Generating" : "Generate the pack"}
      </Button>
      <Problem state={state} />
    </form>
  );
}

/** Signing is the one step here that cannot be taken back, so it asks once more and says so. */
export function SignPackButton({ month, label, signer }: { month: string; label: string; signer: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(signPackAction, START);
  // Once signed, the page comes back without this button, and the dialog goes with it.
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="primary" data-testid="sign-pack">
          Sign the pack
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`Sign the pack for ${label}`}
        description={`It will be signed as ${signer}, with the time. The document is then kept exactly as it reads now. It cannot be changed or signed again, and later imports will not alter it.`}
      >
        <form action={action} className="flex flex-col gap-4">
          <HiddenField name="month" value={month} />
          <Problem state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending} data-testid="confirm-sign">
              {pending ? "Signing" : "Sign the pack"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
