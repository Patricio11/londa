"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { commitAction, discardAction, reopenAction, type StepState } from "@/app/(app)/imports/actions";
import { Button } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";

function CommitButton({ rows }: { rows: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Committing. Keep this page open" : `Commit ${rows} rows`}
    </Button>
  );
}

/** Step 4's button, with the two ways back beside it. */
export function CommitForm({ id, rows, canCommit }: { id: string; rows: string; canCommit: boolean }) {
  // A clean commit refreshes the page from the server, which then shows the result.
  const [state, action] = useActionState<StepState, FormData>(commitAction, { error: null });

  return (
    <div className="flex flex-col gap-3">
      {state.error ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          {state.error} Nothing was saved.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {canCommit ? (
          <form action={action}>
            <HiddenField name="id" value={id} />
            <CommitButton rows={rows} />
          </form>
        ) : null}
        <form action={reopenAction}>
          <HiddenField name="id" value={id} />
          <Button type="submit">Change the columns</Button>
        </form>
        <form action={discardAction}>
          <HiddenField name="id" value={id} />
          <Button type="submit" variant="quiet">
            Discard this file
          </Button>
        </form>
      </div>
    </div>
  );
}
