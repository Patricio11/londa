"use client";

import { useActionState, useState } from "react";
import { saveListAction, type SaveState } from "@/app/(app)/lists/actions";
import { Button } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";
import { TextField } from "@/components/ui/TextField";

const START: SaveState = {};

/** Names and saves the list on screen. The filters travel with it. The players are worked out again on the server. */
export function SaveForm({ filters, count }: { filters: { source: string; product: string; level: string }; count: number }) {
  const [state, action, pending] = useActionState(saveListAction, START);
  // Held here so a refused save does not empty it.
  const [name, setName] = useState("");
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="save-list">
      <HiddenField name="source" value={filters.source} />
      <HiddenField name="product" value={filters.product} />
      <HiddenField name="level" value={filters.level} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Name of the list" name="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="min-w-[200px] flex-1" />
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving" : `Save this list of ${count}`}
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
