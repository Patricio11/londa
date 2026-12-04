"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { assignOwner, markContacted, recordAction, type WorkState } from "@/app/(app)/work/actions";
import { endReview, placeReview, releaseLock } from "@/app/(app)/work/locks";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/Menu";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";
import { Tooltip } from "@/components/ui/Tooltip";
import { CONTACT_CHANNEL_LABEL, CONTACT_CHANNELS, PROTECT_ACTION_LABEL, PROTECT_ACTIONS, type WorkList } from "@/lib/work/kinds";

const START: WorkState = {};

function Problem({ state }: { state: WorkState }) {
  return state.error ? (
    <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
      {state.error}
    </p>
  ) : null;
}

/**
 * Sends a dialog's form to its server action. Done by hand, and not with the form's own action,
 * because that empties every field after each answer: a refused save would lose what was chosen.
 */
function sendWith(submit: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => submit(form));
  };
}

/** Closes the dialog once the server says the entry was saved. */
function useCloseWhenSaved(state: WorkState, close: () => void) {
  useEffect(() => {
    if (state.ok) close();
    // Only a new result from the server should close it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

export function RecordActionButton({ weekId, code, variant = "secondary" }: { weekId: string; code: string; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(recordAction, START);
  // The fields are held here: a save the server refuses must not empty what was already chosen and written.
  const [action, setAction] = useState("");
  const [note, setNote] = useState("");
  useCloseWhenSaved(state, () => {
    setOpen(false);
    setAction("");
    setNote("");
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size="sm" data-testid="record-action">
          Record action
        </Button>
      </DialogTrigger>
      <DialogContent title={`Record action for ${code}`} description="Choose what was done and write a note. The entry cannot be edited afterwards, only followed by another.">
        <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
          <HiddenField name="weekId" value={weekId} />
          <HiddenField name="code" value={code} />
          <Select
            label="What was done"
            name="action"
            value={action}
            onValueChange={setAction}
            placeholder="Choose an action"
            options={PROTECT_ACTIONS.map((a) => ({ value: a, label: PROTECT_ACTION_LABEL[a] }))}
            testId="action-select"
          />
          <TextArea label="Note · required" name="note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} hint="What was said or seen. Write no names, phone numbers or ID numbers." />
          <Problem state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save the action"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MarkContactedButton({ weekId, code }: { weekId: string; code: string }) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(markContacted, START);
  const [channel, setChannel] = useState("");
  const [offer, setOffer] = useState("");
  useCloseWhenSaved(state, () => {
    setOpen(false);
    setChannel("");
    setOffer("");
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid="mark-contacted">
          Mark contacted
        </Button>
      </DialogTrigger>
      <DialogContent title={`Mark ${code} contacted`} description="Record how the player was reached and what was offered. Londa does not send the message.">
        <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
          <HiddenField name="weekId" value={weekId} />
          <HiddenField name="code" value={code} />
          <Select
            label="Channel"
            name="channel"
            value={channel}
            onValueChange={setChannel}
            placeholder="Choose a channel"
            options={CONTACT_CHANNELS.map((c) => ({ value: c, label: CONTACT_CHANNEL_LABEL[c] }))}
            testId="channel-select"
          />
          <TextField label="Offer" name="offer" maxLength={200} value={offer} onChange={(e) => setOffer(e.target.value)} hint="What was offered, in a few words. Leave empty if nothing was." />
          <Problem state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface OwnerOption {
  id: string;
  name: string;
  initials: string;
}

const AVATAR = "flex h-7 w-7 items-center justify-center rounded-full border border-rule-strong bg-sheet-2 font-mono text-[11px] font-medium";

/** The owner of a row. Someone who works the list can change it. Everyone else sees the initials. */
export function OwnerControl({
  weekId,
  code,
  list,
  owner,
  options,
}: {
  weekId: string;
  code: string;
  list: WorkList;
  owner: OwnerOption | null;
  /** The people who can own a row on this list. Empty when the viewer may not assign. */
  options: readonly OwnerOption[];
}) {
  const [, submit, pending] = useActionState(assignOwner, START);
  if (options.length === 0) {
    if (!owner) return null;
    return (
      <Tooltip label={`Owner: ${owner.name}`} side="top">
        <span className={AVATAR} tabIndex={0}>
          {owner.initials}
          <span className="sr-only">, owner: {owner.name}</span>
        </span>
      </Tooltip>
    );
  }
  const choose = (ownerId: string) => {
    const form = new FormData();
    form.set("weekId", weekId);
    form.set("code", code);
    form.set("list", list);
    form.set("ownerId", ownerId === "none" ? "" : ownerId);
    submit(form);
  };
  return (
    <Menu>
      <MenuTrigger asChild>
        {owner ? (
          <Button variant="quiet" size="sm" className="!h-8 !px-0.5" aria-label={`Owner: ${owner.name}. Change owner of ${code}`} data-testid="owner" disabled={pending}>
            <span className={AVATAR}>{owner.initials}</span>
          </Button>
        ) : (
          <Button variant="quiet" size="sm" className="!h-8 !px-2 text-ink-3" aria-label={`Assign an owner to ${code}`} data-testid="owner" disabled={pending}>
            Assign
          </Button>
        )}
      </MenuTrigger>
      {owner ? <span className="hidden h-7 w-7 items-center justify-center rounded-full border border-rule-strong font-mono text-[11px] font-medium print:inline-flex" aria-hidden="true">{owner.initials}</span> : null}
      <MenuContent>
        <MenuLabel>Owner of {code}</MenuLabel>
        <MenuRadioGroup value={owner?.id ?? "none"} onValueChange={choose}>
          {options.map((o) => (
            <MenuRadioItem key={o.id} value={o.id}>
              {o.name}
            </MenuRadioItem>
          ))}
          <MenuRadioItem value="none">No owner</MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

const LOCK_ACTS = {
  place: {
    action: placeReview,
    button: "Place under review",
    title: (code: string) => `Place ${code} under review`,
    description: "The player is locked out of every promotion until a protection officer ends the review. The note is kept with the lock.",
    save: "Place under review",
    testId: "place-review",
  },
  end: {
    action: endReview,
    button: "End the review",
    title: (code: string) => `End the review of ${code}`,
    description: "Ending the review lifts this lock only. Any other lock on the player stays. The note is kept.",
    save: "End the review",
    testId: "end-review",
  },
  release: {
    action: releaseLock,
    button: "Release the lock",
    title: (code: string) => `Release the lock on ${code}`,
    description: "The player becomes open to promotion again, if nothing else holds them back. The release and its note go in the audit log.",
    save: "Release the lock",
    testId: "release-lock",
  },
} as const;

/** A recorded act on a lock: a protection officer, a required note, and nothing else to fill in. */
export function LockActButton({ act, code }: { act: keyof typeof LOCK_ACTS; code: string }) {
  const copy = LOCK_ACTS[act];
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(copy.action, START);
  const [note, setNote] = useState("");
  useCloseWhenSaved(state, () => {
    setOpen(false);
    setNote("");
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid={copy.testId}>
          {copy.button}
        </Button>
      </DialogTrigger>
      <DialogContent title={copy.title(code)} description={copy.description}>
        <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
          <HiddenField name="code" value={code} />
          <TextArea label="Note · required" name="note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} hint="Why, in a sentence or two. Write no names, phone numbers or ID numbers." />
          <Problem state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving" : copy.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
