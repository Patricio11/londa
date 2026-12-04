"use client";

import { startTransition, useActionState } from "react";
import { switchPromoAction } from "@/app/(app)/settings/actions";
import type { WorkState } from "@/app/(app)/work/actions";
import { Switch } from "@/components/ui/Switch";

/** One product's promotion switch. The server decides: a product that needs a grant cannot be switched on without one. */
export function PromoSwitch({ product, label, on, disabled }: { product: string; label: string; on: boolean; disabled?: boolean }) {
  const [state, submit, pending] = useActionState<WorkState, FormData>(switchPromoAction, {});
  return (
    <div className="flex flex-col items-start gap-1 rail:items-end">
      <Switch
        label={`Promote ${label}`}
        checked={on}
        disabled={disabled || pending}
        testId="promo-switch"
        onChange={(next) => {
          const form = new FormData();
          form.set("product", product);
          form.set("on", String(next));
          startTransition(() => submit(form));
        }}
      />
      {state.error ? (
        <p role="alert" className="max-w-[320px] text-[13px] font-medium rail:text-right">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
