"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { askReissuePack, askReopenWeek, grantOrDecline, scoreReopenedWeek, withdraw } from "@/app/(app)/requests/actions";
import { askPromoteAction, revokePromoteAction } from "@/app/(app)/settings/actions";
import type { WorkState } from "@/app/(app)/work/actions";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { TextArea } from "@/components/ui/TextArea";

const START: WorkState = {};

function Problem({ state }: { state: WorkState }) {
  return state.error ? (
    <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
      {state.error}
    </p>
  ) : null;
}

function sendWith(submit: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => submit(form));
  };
}

function useCloseWhenDone(state: WorkState, close: () => void) {
  useEffect(() => {
    if (state.ok) close();
    // Only a new answer from the server closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

/** A dialog with one required note, sent to a server action. */
function NoteDialog({
  action,
  fields,
  button,
  buttonVariant = "secondary",
  title,
  description,
  save,
  noteLabel = "Note · required",
  hint,
  testId,
}: {
  action: (state: WorkState, form: FormData) => Promise<WorkState>;
  fields: Record<string, string>;
  button: string;
  buttonVariant?: "primary" | "secondary" | "quiet";
  title: string;
  description: string;
  save: string;
  noteLabel?: string;
  hint: string;
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, START);
  const [note, setNote] = useState("");
  useCloseWhenDone(state, () => {
    setOpen(false);
    setNote("");
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
          <TextArea label={noteLabel} name="note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} hint={hint} />
          <Problem state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending || note.trim().length < 10}>
              {pending ? "Sending" : save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AskReopenWeekButton({ weekId, week }: { weekId: string; week: number }) {
  return (
    <NoteDialog
      action={askReopenWeek}
      fields={{ subject: weekId }}
      button="Ask to reopen this week"
      title={`Ask to reopen Week ${week}`}
      description="Week lists freeze once their week is over, so what staff saw stays on record. The platform owner can reopen this one until the end of this week, so it can be scored again with the files and rules as they are now."
      save="Send to the platform owner"
      hint="Why it must be scored again: a late file, a corrected file, a rule that was wrong. The platform owner reads this."
      testId="ask-reopen"
    />
  );
}

export function AskReissuePackButton({ month, label }: { month: string; label: string }) {
  return (
    <NoteDialog
      action={askReissuePack}
      fields={{ subject: month }}
      button="Ask to re-issue"
      title={`Ask to re-issue the pack for ${label}`}
      description="A signed pack is never changed. If it is re-issued, the signed document is kept exactly as it was, with its hash, and the pack becomes a draft to review and sign again."
      save="Send to the platform owner"
      hint="What is wrong with the signed pack, and what changed since. The platform owner reads this."
      testId="ask-reissue"
    />
  );
}

export function AskPromoteButton({ product, label }: { product: string; label: string }) {
  return (
    <NoteDialog
      action={askPromoteAction}
      fields={{ product }}
      button="Ask the platform owner"
      title={`Ask to promote ${label}`}
      description="Casino products and virtual sports are promoted only after the platform owner grants it. The grant waits on the attorney's answer on casino games. Once granted, you switch the product on here."
      save="Send to the platform owner"
      hint="Why you want to promote it, and to whom. The platform owner reads this."
      testId="ask-promote"
    />
  );
}

export function RevokePromoteButton({ orgId, product, label }: { orgId: string; product: string; label: string }) {
  return (
    <NoteDialog
      action={revokePromoteAction}
      fields={{ orgId, product }}
      button="Take back"
      title={`Take back the grant for ${label}`}
      description="The product is switched off for promotion at once. Lists already saved for it can no longer be exported."
      save="Take back the grant"
      hint="Why the grant is taken back. The operator reads this in its audit log."
      testId="revoke-promote"
    />
  );
}

export function DecideButtons({ id, what }: { id: string; what: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <NoteDialog
        action={grantOrDecline}
        fields={{ id, decision: "grant" }}
        button="Grant"
        buttonVariant="primary"
        title={`Grant: ${what}`}
        description="The operator is told, and the grant is written to their audit log with your note."
        save="Grant the request"
        hint="Why it is granted, and anything the operator must do next."
        testId="grant-request"
      />
      <NoteDialog
        action={grantOrDecline}
        fields={{ id, decision: "decline" }}
        button="Decline"
        title={`Decline: ${what}`}
        description="Nothing changes for the operator. The refusal is written to their audit log with your note."
        save="Decline the request"
        hint="Why it is declined, so the operator knows what to do instead."
        testId="decline-request"
      />
    </div>
  );
}

function OneClick({ action, fields, label, working, testId }: { action: (state: WorkState, form: FormData) => Promise<WorkState>; fields: Record<string, string>; label: string; working: string; testId: string }) {
  const [state, submit, pending] = useActionState(action, START);
  return (
    <form onSubmit={sendWith(submit)} className="flex flex-col items-start gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <HiddenField key={name} name={name} value={value} />
      ))}
      <Button type="submit" size="sm" disabled={pending} data-testid={testId} aria-busy={pending}>
        {pending ? working : label}
      </Button>
      <Problem state={state} />
    </form>
  );
}

export function WithdrawButton({ id }: { id: string }) {
  return <OneClick action={withdraw} fields={{ id }} label="Withdraw" working="Withdrawing" testId="withdraw-request" />;
}

export function ScoreAgainButton({ weekId, week }: { weekId: string; week: number }) {
  return <OneClick action={scoreReopenedWeek} fields={{ subject: weekId }} label={`Score Week ${week} again`} working="Scoring" testId="score-again" />;
}
