"use client";

import { confirmNoContactAction, nameSourceAction } from "@/app/(app)/imports/source-actions";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Checkbox } from "@/components/ui/Checkbox";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function NameSourceButton({ current, known }: { current: string | null; known: readonly string[] }) {
  return (
    <ActionDialog
      action={nameSourceAction}
      button={current ? "Change" : "Name the platform"}
      title="Where your files come from"
      description="The betting platform your files are exported from, as its maker calls it. Londa keeps the way one operator's files are matched, by platform, to start the next operator on the same platform."
      save="Save"
      testId="name-source"
    >
      <TextField
        label="Platform"
        name="platform"
        required
        autoComplete="off"
        maxLength={80}
        defaultValue={current ?? ""}
        hint={known.length > 0 ? `Londa already knows the files of: ${known.join(", ")}. Write the same name if yours is one of them.` : "For example the name of your sportsbook or casino platform."}
      />
    </ActionDialog>
  );
}

export function ConfirmNoContactButton({ again }: { again: boolean }) {
  return (
    <ActionDialog
      action={confirmNoContactAction}
      button={again ? "Confirm again" : "Confirm"}
      buttonVariant={again ? "secondary" : "primary"}
      title="No personal contact detail"
      description="Londa works on player codes. Your files must hold no name, phone number, email address, street address or ID number. Look at the columns listed on this screen, and at a sample of each file, before you confirm."
      save="Confirm"
      testId="confirm-no-contact"
    >
      <Checkbox name="confirm" label="I have looked at a sample of our files. None holds a name, a phone number, an email address, a street address or an ID number." />
      <TextArea label="Which files you looked at" name="note" maxLength={500} required hint="For example: the players, deposits and bets exports of 1 December, the first 200 rows of each." />
    </ActionDialog>
  );
}
