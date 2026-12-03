"use client";

import { Button } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";

/** Error: what failed, whether anything was saved, what to do next. No apology, no jokes. */
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <BlockedState
      title="This screen could not be loaded"
      action={
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
      }
    >
      Nothing was changed or saved. If it keeps happening, check that the database is running, then try again.
    </BlockedState>
  );
}
