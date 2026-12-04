"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAiFiltersAction } from "@/app/(app)/rules/actions";
import { Switch } from "@/components/ui/Switch";

export function AssistantSwitch({ on, disabled }: { on: boolean; disabled: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (next: boolean) =>
    start(async () => {
      const result = await setAiFiltersAction(next);
      if (result.ok) {
        setError(null);
        router.refresh();
      } else setError(result.error);
    });
  return (
    <div className="flex flex-col items-start gap-2">
      <Switch label="Plain-language filters" checked={on} onChange={set} disabled={disabled || pending} testId="assistant-switch" />
      {error ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          {error}
        </p>
      ) : null}
    </div>
  );
}
