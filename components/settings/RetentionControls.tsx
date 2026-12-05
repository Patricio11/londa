"use client";

import { startTransition, useActionState } from "react";
import { checkRetentionAction, pruneAction } from "@/app/(app)/settings/actions";
import type { WorkState } from "@/app/(app)/work/actions";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/TextArea";

/** Counts the rows past the period now. It only reports. */
export function CheckRetentionButton() {
  const [state, submit, pending] = useActionState<WorkState, FormData>(checkRetentionAction, {});
  return (
    <div className="flex flex-col items-start gap-1">
      <Button disabled={pending} onClick={() => startTransition(() => submit(new FormData()))} data-testid="check-retention">
        {pending ? "Counting" : "Count again now"}
      </Button>
      {state.error ? <p role="alert" className="text-[13px] font-medium">{state.error}</p> : null}
    </div>
  );
}

export function PruneButton({ report, total, cutoff }: { report: string; total: string; cutoff: string }) {
  return (
    <ActionDialog
      action={pruneAction}
      fields={{ report }}
      button="Delete these rows"
      buttonVariant="primary"
      title={`Delete ${total} rows from before ${cutoff}`}
      description="The rows are deleted for good. The daily summary worked out from them, the weekly lists, the work done on them, signed packs and the audit log all stay. A player's page will show no bets or deposits from before that day."
      save="Delete them"
      working="Starting"
      testId="prune"
    >
      <TextArea label="Who agreed these rows can go · required" name="note" maxLength={1000} hint="Written to the audit log with your name." />
    </ActionDialog>
  );
}
