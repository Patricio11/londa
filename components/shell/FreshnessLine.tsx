import { Clock } from "lucide-react";
import type { Freshness } from "@/lib/freshness";

/**
 * Always visible, never decorative (DESIGN.md 5.2). The state is carried by words and weight.
 * It never borrows ochre or clay: those mean a player, not a file.
 */
export function FreshnessLine({ freshness }: { freshness: Freshness }) {
  if (freshness.state === "stale") {
    return (
      <div
        data-testid="freshness"
        data-state="stale"
        className="rounded-tag border border-rule-strong bg-sheet-2 px-2.5 py-1 text-[13px] font-semibold text-ink"
      >
        {freshness.text}
      </div>
    );
  }
  if (freshness.state === "due") {
    return (
      <div data-testid="freshness" data-state="due" className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
        <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
        {freshness.text}
      </div>
    );
  }
  return (
    <div data-testid="freshness" data-state={freshness.state} className="text-[13px] text-ink-2">
      {freshness.text}
    </div>
  );
}
