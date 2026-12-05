"use client";

import { useActionState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { holdSealAction, type HeldState } from "@/app/(app)/audit/actions";
import { Button } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextField } from "@/components/ui/TextField";
import { sendWith } from "@/lib/send-form";

const START: HeldState = {};

export interface DaySeal {
  /** "Wed 2 Dec 2026" */
  day: string;
  entries: string;
  seal: string;
}

/**
 * The log's seal at the end of each day, which leaves Londa in the Monday email and through the
 * operator's own system, and the place to hold a copy kept outside against the log.
 */
export function OutsideSeals({ days }: { days: DaySeal[] }) {
  const [state, submit, pending] = useActionState<HeldState, FormData>(holdSealAction, START);
  const bad = Boolean(state.error) || (state.held !== undefined && state.held.answer !== "holds");
  return (
    <section className="flex flex-col gap-3 rounded-panel border border-rule bg-sheet px-4 py-4 desk:px-5" aria-labelledby="outside-title" data-testid="outside-seals">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="outside-title" className="text-[15px] font-semibold">Seals kept outside Londa</h2>
        <p className="max-w-[640px] text-[13px] text-ink-2">
          At the end of each day the log&apos;s seal is written down, and a copy leaves Londa: in the Monday email, and to your own
          system if it fetches them. A copy that has left cannot be rewritten by anyone here. Hold one against the log at any
          time: if the log had been rewritten, it would no longer match.
        </p>
      </div>
      {days.length === 0 ? (
        <p className="text-[13px] text-ink-2" data-testid="no-day-seals">No day has ended with an entry in the log yet. The first seal is written down after midnight.</p>
      ) : (
        <Disclosure summary={`The newest ${days.length === 1 ? "daily seal" : `${days.length} daily seals`}`} testId="day-seals">
          <table className="ltable">
            <thead>
              <tr>
                <th scope="col">End of</th>
                <th scope="col" className="num">Entries</th>
                <th scope="col">Seal</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} data-testid="day-seal">
                  <td data-lead className="whitespace-nowrap">{d.day}</td>
                  <td data-label="Entries" className="num">{d.entries}</td>
                  <td data-label="Seal" data-long className="font-mono text-[12px] break-all text-ink">{d.seal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Disclosure>
      )}
      <form onSubmit={sendWith(submit)} className="flex flex-col gap-3 border-t border-rule pt-3" data-testid="hold-seal-form">
        <h3 className="text-[13px] font-semibold">Hold a copy against the log</h3>
        <div className="flex flex-wrap items-start gap-3">
          <TextField label="Entries" name="entries" inputMode="numeric" autoComplete="off" className="w-[140px]" hint="As the copy says." />
          <TextField label="Seal" name="seal" autoComplete="off" spellCheck={false} className="w-full max-w-[640px] font-mono" hint="64 characters." />
        </div>
        <div>
          <Button type="submit" size="sm" disabled={pending} aria-busy={pending} data-testid="hold-seal">
            {pending ? "Checking" : "Hold it against the log"}
          </Button>
        </div>
        {state.error || state.held ? (
          <div role={bad ? "alert" : "status"} data-testid="held-result" data-answer={state.held?.answer ?? "error"} className="flex items-start gap-2.5 rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2.5">
            {bad ? <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-clay" /> : <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-2" />}
            <p className="min-w-0 font-medium">{state.error ?? state.held?.words}</p>
          </div>
        ) : null}
      </form>
    </section>
  );
}
