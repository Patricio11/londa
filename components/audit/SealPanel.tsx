"use client";

import { useState, useTransition } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { checkSealAction, type SealResult } from "@/app/(app)/audit/actions";
import { Button } from "@/components/ui/Button";

/** The seal of the newest entry, and a check that works every seal out again. */
export function SealPanel({ entries, seal }: { entries: string; seal: string | null }) {
  const router = useRouter();
  const [result, setResult] = useState<SealResult | null>(null);
  const [pending, start] = useTransition();
  const check = () =>
    start(async () => {
      setResult(await checkSealAction());
      router.refresh();
    });
  const bad = result !== null && (!result.ok || !result.intact);

  return (
    <section className="flex flex-col gap-3 rounded-panel border border-rule bg-sheet px-4 py-4 desk:px-5" aria-labelledby="seal-title" data-testid="seal-panel">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="seal-title" className="text-[15px] font-semibold">Sealed log</h2>
          <p className="max-w-[640px] text-[13px] text-ink-2">
            Each entry is sealed to the one before it as it is written, and the database refuses to change or remove one. If an
            entry is altered anyway, its seal and every seal after it stop matching, and the check says where.
          </p>
        </div>
        <Button onClick={check} disabled={pending || seal === null} data-testid="check-seal">
          {pending ? "Checking" : "Check the seal"}
        </Button>
      </div>
      {seal ? (
        <p className="text-[13px] text-ink-2">
          Seal of the newest of {entries} entries:{" "}
          <span className="font-mono text-[12px] break-all text-ink" data-testid="seal-head">{seal}</span>
        </p>
      ) : (
        <p className="text-[13px] text-ink-2">There is no entry to seal yet.</p>
      )}
      {result ? (
        <div
          role={bad ? "alert" : "status"}
          data-testid="seal-result"
          data-intact={result.ok && result.intact ? "true" : "false"}
          className="flex items-start gap-2.5 rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2.5"
        >
          {bad ? <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-clay" /> : <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-2" />}
          <div className="flex min-w-0 flex-col gap-1 font-medium">
            {result.ok ? result.lines.map((line) => <p key={line}>{line}</p>) : <p>{result.error}</p>}
          </div>
        </div>
      ) : null}
    </section>
  );
}
