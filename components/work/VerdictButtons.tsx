"use client";

import { Check } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { judgeFlag, type VerdictState } from "@/app/(app)/work/verdicts";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { TextArea } from "@/components/ui/TextArea";
import { VERDICT_LABEL, VERDICT_MEANS, VERDICTS, type Verdict } from "@/lib/pilot/words";

const START: VerdictState = {};

/**
 * The verdict on one flag: three buttons, one of them pressed once it is judged. Pressing one
 * saves at once. "With a note" opens a box to say why, which is kept with the verdict.
 */
export function VerdictButtons({ weekId, code, signalId, signalName, current, note }: { weekId: string; code: string; signalId: string; signalName: string; current: Verdict | null; note: string | null }) {
  const [state, submit, pending] = useActionState(judgeFlag, START);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(note ?? "");
  const [chosen, setChosen] = useState<Verdict>(current ?? "noise");
  // Only a new answer from the server closes the box.
  const [seen, setSeen] = useState<VerdictState>(START);
  if (state !== seen) {
    setSeen(state);
    if (state.ok) setOpen(false);
  }
  const send = (verdict: Verdict, withNote: string | null) => {
    const form = new FormData();
    form.set("weekId", weekId);
    form.set("code", code);
    form.set("signalId", signalId);
    form.set("verdict", verdict);
    if (withNote) form.set("note", withNote);
    startTransition(() => submit(form));
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="verdict" data-signal={signalId} data-verdict={current ?? "none"}>
      <div role="group" aria-label={`Verdict on ${signalName} for ${code}`} className="flex flex-wrap gap-1.5">
        {VERDICTS.map((v) => (
          <Button
            key={v}
            size="sm"
            variant={current === v ? "primary" : "secondary"}
            aria-pressed={current === v}
            disabled={pending}
            title={VERDICT_MEANS[v]}
            data-testid={`verdict-${v}`}
            onClick={() => send(v, null)}
          >
            {current === v ? <Check size={14} strokeWidth={2.5} aria-hidden="true" /> : null}
            {VERDICT_LABEL[v]}
          </Button>
        ))}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="quiet" data-testid="verdict-note">
              {note ? "Change the note" : "With a note"}
            </Button>
          </DialogTrigger>
          <DialogContent title={`${signalName}, ${code}`} description="Say what you judged and why. The verdict is kept as a new entry: an earlier one stays on the record.">
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                send(chosen, draft.trim() || null);
              }}
            >
              <div role="group" aria-label="Verdict" className="flex flex-wrap gap-1.5">
                {VERDICTS.map((v) => (
                  <Button key={v} size="sm" variant={chosen === v ? "primary" : "secondary"} aria-pressed={chosen === v} onClick={() => setChosen(v)} data-testid={`note-verdict-${v}`}>
                    {chosen === v ? <Check size={14} strokeWidth={2.5} aria-hidden="true" /> : null}
                    {VERDICT_LABEL[v]}
                  </Button>
                ))}
              </div>
              <p className="text-[13px] text-ink-2">{VERDICT_MEANS[chosen]}</p>
              <TextArea label="Note · optional" name="note" maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} hint="What made it right or noise. Write no names, phone numbers or ID numbers." />
              {state.error ? (
                <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
                  {state.error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="quiet" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={pending}>
                  {pending ? "Saving" : "Save the verdict"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {state.error && !open ? (
        <p role="alert" className="text-[13px] font-medium">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
