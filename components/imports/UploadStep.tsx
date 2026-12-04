"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDrop } from "@/components/ui/FileDrop";

interface Outcome {
  name: string;
  ok: boolean;
  message: string;
}

/** Step 1. Each file is sent on its own, one after the other, and streamed to the server. */
export function UploadStep() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);

  const send = async (files: File[]) => {
    const done: Outcome[] = [];
    const ids: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Uploading ${file.name} (${i + 1} of ${files.length})`);
      try {
        const response = await fetch("/api/imports/upload", {
          method: "POST",
          headers: { "x-file-name": encodeURIComponent(file.name), "content-type": "text/csv" },
          body: file,
        });
        const body = (await response.json()) as { id?: string; error?: string };
        if (response.ok && body.id) {
          ids.push(body.id);
          done.push({ name: file.name, ok: true, message: "Uploaded" });
        } else {
          done.push({ name: file.name, ok: false, message: body.error ?? "The upload failed. Nothing was saved." });
        }
      } catch {
        done.push({ name: file.name, ok: false, message: "The upload did not reach the server. Nothing was saved. Try again." });
      }
      setOutcomes([...done]);
    }
    setBusy(null);
    const failed = done.some((d) => !d.ok);
    const first = ids[0];
    if (!failed && ids.length === 1 && first) router.push(`/imports/${first}`);
    else if (!failed && ids.length > 1) router.push("/imports");
    else router.refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <FileDrop
        label="Drag this week's files here"
        hint="CSV files exported from your betting platform: players, deposits, withdrawals, the game list, bets, game sessions, bonuses and limit changes. Player codes only. A file with a name, ID number, phone number or email column is refused."
        accept=".csv,text/csv"
        multiple
        disabled={busy !== null}
        onFiles={send}
      />
      <p role="status" aria-live="polite" className="min-h-5 text-[13px] text-ink-2">
        {busy}
      </p>
      {outcomes.length > 0 ? (
        <ul className="flex flex-col rounded-panel border border-rule bg-sheet">
          {outcomes.map((o) => (
            <li key={o.name} className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-b border-rule px-5 py-3 last:border-b-0">
              <span className="font-mono text-[13px]">{o.name}</span>
              <span className={o.ok ? "text-ink-2" : "font-medium text-ink"}>{o.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
