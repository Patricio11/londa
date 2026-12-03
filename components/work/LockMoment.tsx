"use client";

import { useState } from "react";
import { LockTag } from "@/components/ui/LockTag";
import { cx } from "@/lib/cx";

/**
 * The one composed moment (DESIGN.md 4). The line says whether the player can be promoted to.
 * When a lock lands while the user is looking, it is struck through left to right and the lock
 * tag presses in. It plays once, only for a lock that arrived on this screen: a player who was
 * already locked when the page opened shows the final state, still.
 */
export function LockMoment({ locked, reason, open }: { locked: boolean; reason: string | null; /** The line when the player is not locked. */ open: string }) {
  const [was, setWas] = useState(locked);
  const [play, setPlay] = useState(false);
  if (was !== locked) {
    setWas(locked);
    setPlay(locked);
  }
  if (!locked) {
    return (
      <p className="text-[13px] text-ink-2" data-testid="lock-line" data-locked="false">
        {open}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-2" data-testid="lock-line" data-locked="true" data-played={play ? "true" : "false"}>
      <span className="relative text-ink-3">
        <span aria-hidden="true">Open to promotions</span>
        <span aria-hidden="true" className={cx("absolute top-1/2 left-0 h-px w-full origin-left bg-ink-2", play && "lock-strike")} />
      </span>
      <span className={cx("inline-flex", play && "lock-press")}>
        <LockTag reason={reason ?? "Locked"} side="bottom" />
      </span>
      <span className="basis-full">Held back from every list and export.</span>
    </p>
  );
}
