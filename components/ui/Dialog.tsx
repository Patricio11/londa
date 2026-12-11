"use client";

import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { ICON_BUTTON_CLASS } from "@/components/ui/IconButton";
import { cx } from "@/lib/cx";

export const Dialog = Radix.Root;
export const DialogTrigger = Radix.Trigger;
export const DialogClose = Radix.Close;

/** Londa's dialog. Focus is trapped while it is open and returns to the trigger when it closes. */
export function DialogContent({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-40 bg-scrim" />
      <Radix.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-panel border border-rule-strong bg-sheet p-5 shadow-float">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Radix.Title className="text-[15px] font-semibold">{title}</Radix.Title>
            {description ? (
              <Radix.Description className="text-[13px] text-ink-2">{description}</Radix.Description>
            ) : null}
          </div>
          <Radix.Close aria-label="Close" className={ICON_BUTTON_CLASS + " -mt-2 -mr-2"}>
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
          </Radix.Close>
        </div>
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}

/** What a record is about: a player who may leave, a player who may be coming to harm, a lock, or none of these. */
export type RecordTone = "keep" | "protect" | "lock" | "plain";

const MARK: Record<RecordTone, string> = { keep: "bg-ochre", protect: "bg-clay", lock: "bg-lock", plain: "bg-rule-strong" };
const STAMP: Record<RecordTone, string> = { keep: "border-ochre text-ochre", protect: "border-clay text-clay", lock: "border-lock text-lock", plain: "border-ink-3 text-ink-2" };

/** The stamp on a record: how it stands, in a word or two. Square-cornered, never a pill. */
export function Stamp({ tone = "plain", children }: { tone?: RecordTone; children: ReactNode }) {
  return (
    <span data-testid="stamp" className={cx("inline-flex shrink-0 items-center rounded-tag border-[1.5px] px-1.5 py-[3px] font-mono text-[11px] leading-none font-medium tracking-[0.1em] uppercase", STAMP[tone])}>
      {children}
    </span>
  );
}

/**
 * One record, taken out of its ledger to be read on its own (DESIGN.md 6, Record card). It keeps
 * the ledger's margin down its left edge with the list's mark in it, says what kind of record it
 * is above its name, carries a stamp for how it stands, and ends in a foot for where to go next.
 * On a phone it rises from the bottom edge. Focus is trapped while it is open and returns to what
 * opened it.
 */
export function RecordContent({
  kind,
  title,
  mono,
  description,
  tone = "plain",
  marks = 1,
  stamp,
  foot,
  children,
}: {
  /** The kind of record, set small above its name: "Audit entry". */
  kind: string;
  title: string;
  /** Set the name in the mono face: a player code or a message number. */
  mono?: boolean;
  description?: string;
  tone?: RecordTone;
  /** How many marks stand in the margin: one for each step of a level. */
  marks?: number;
  stamp?: ReactNode;
  /** Where the record leads: links set as buttons, along the foot. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="scrim-in fixed inset-0 z-40 bg-scrim" />
      <Radix.Content
        data-testid="record"
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cx(
          "record-in fixed z-50 flex max-h-[88dvh] overflow-hidden border-rule-strong bg-sheet shadow-float",
          "inset-x-0 bottom-0 rounded-t-[8px] border-t",
          "rail:inset-x-auto rail:top-1/2 rail:bottom-auto rail:left-1/2 rail:w-[min(580px,calc(100vw-48px))] rail:-translate-x-1/2 rail:-translate-y-1/2 rail:rounded-panel rail:border",
        )}
      >
        {/* The margin of the ledger this record came from. */}
        <div className="flex w-7 shrink-0 justify-center gap-[3px] border-r border-rule bg-sheet-2 pt-[22px]" aria-hidden="true">
          {Array.from({ length: Math.max(1, marks) }, (_, i) => (
            <span key={i} className={cx("h-3.5 w-[3px] rounded-full", MARK[tone])} />
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-rule px-5 pt-4 pb-3.5">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-mono text-[11px] tracking-[0.1em] text-ink-3 uppercase">{kind}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Radix.Title className={cx("text-[18px] leading-tight font-semibold tracking-[-0.01em] break-words", mono && "font-mono text-[17px] font-medium tracking-normal")}>{title}</Radix.Title>
                {stamp}
              </div>
              {description ? <Radix.Description className="text-[13px] leading-[1.45] text-ink-2">{description}</Radix.Description> : null}
            </div>
            <Radix.Close aria-label="Close" className={ICON_BUTTON_CLASS + " -mt-1.5 -mr-2 shrink-0"}>
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
            </Radix.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">{children}</div>
          {foot ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rule bg-sheet-2 px-5 py-3 pb-[calc(12px+env(safe-area-inset-bottom))] rail:pb-3" data-testid="record-foot">
              {foot}
            </div>
          ) : null}
        </div>
      </Radix.Content>
    </Radix.Portal>
  );
}
