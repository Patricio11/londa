"use client";

import { Lock } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

/**
 * The one pill in the system (DESIGN.md 6): bottle green, a small padlock, the word "Locked".
 * The reason shows on hover and on keyboard focus, and is always read out.
 */
export function LockTag({ reason, side = "top" }: { reason: string; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <Tooltip label={reason} side={side}>
      <span
        tabIndex={0}
        data-testid="lock-tag"
        className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-lock-soft px-2 text-[12px] font-semibold text-lock"
      >
        <Lock size={12} strokeWidth={2.25} aria-hidden />
        Locked
        <span className="sr-only">: {reason}</span>
      </span>
    </Tooltip>
  );
}
