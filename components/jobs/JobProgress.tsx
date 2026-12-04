"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatCount } from "@/lib/format";

export interface JobView {
  status: "queued" | "running" | "done" | "failed";
  step: string | null;
  done: number | null;
  total: number | null;
  error?: string | null;
}

const EVERY_MS = 600;

/**
 * The progress of a piece of background work: what it is doing now, and how far through, asked
 * again every moment. When the work ends the page is read again from the server, which then shows
 * the result. The page can be closed meanwhile: the work carries on without it.
 */
export function JobProgress({ id, initial, title }: { id: string; initial: JobView; title: string }) {
  const router = useRouter();
  const [job, setJob] = useState<JobView>(initial);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const response = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
        if (stop) return;
        if (response.ok) {
          const next = (await response.json()) as JobView;
          setLost(false);
          setJob(next);
          if (next.status === "done" || next.status === "failed") {
            router.refresh();
            return;
          }
        } else setLost(true);
      } catch {
        if (!stop) setLost(true);
      }
      if (!stop) timer = setTimeout(ask, EVERY_MS);
    };
    timer = setTimeout(ask, EVERY_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, router]);

  const counted = job.done !== null && job.total !== null && job.total > 0;
  const share = counted ? Math.min(1, job.done! / job.total!) : null;
  const step = job.step ?? (job.status === "queued" ? "Waiting to start" : "Working");
  const count = counted
    ? `${formatCount(job.done!)} of ${formatCount(job.total!)}`
    : job.done !== null && job.done > 0
      ? `${formatCount(job.done)} so far`
      : null;

  return (
    <section
      className="flex flex-col gap-3 rounded-panel border border-rule bg-sheet px-5 py-4"
      aria-label={title}
      data-testid="job-progress"
      data-status={job.status}
    >
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <div
        role="progressbar"
        aria-label={step}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share === null ? undefined : Math.round(share * 100)}
        aria-valuetext={count ? `${step}: ${count}` : step}
        className="h-2 overflow-hidden rounded-full bg-sheet-2"
      >
        {share === null ? (
          <div className="job-progress-moving h-full w-1/3 rounded-full bg-action" />
        ) : (
          <div className="h-full rounded-full bg-action transition-[width] duration-300" style={{ width: `${Math.max(2, share * 100)}%` }} />
        )}
      </div>
      <p role="status" aria-live="polite" className="flex flex-wrap justify-between gap-x-6 gap-y-1">
        <span data-testid="job-step">{step}</span>
        {count ? <span className="font-mono text-[13px] text-ink-2" data-testid="job-count">{count}</span> : null}
      </p>
      <p className="text-[13px] text-ink-2">
        {lost
          ? "Londa could not be reached just now. The work carries on, and this line will catch up."
          : "This runs in the background. You can leave this page and come back: the work carries on."}
      </p>
    </section>
  );
}
