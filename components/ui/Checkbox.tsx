import { Check } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Londa's checkbox: a real one, drawn from our tokens, with its words beside it. With `name` and
 * `value` it takes part in a form like any field. The whole row is the target, at least 40px tall.
 */
export function Checkbox({ label, hint, className, id, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode; hint?: ReactNode }) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <label htmlFor={fieldId} className={cx("group flex min-h-10 cursor-pointer items-start gap-3 py-2", rest.disabled && "cursor-not-allowed opacity-60", className)}>
      <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
        <input
          id={fieldId}
          type="checkbox"
          className="peer h-5 w-5 cursor-pointer appearance-none rounded-tag border border-rule-strong bg-sheet transition-colors duration-[120ms] group-hover:border-ink-3 checked:border-action checked:bg-action disabled:cursor-not-allowed"
          {...rest}
        />
        <Check aria-hidden="true" size={14} strokeWidth={2.5} className="pointer-events-none absolute text-on-action opacity-0 peer-checked:opacity-100" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[14px] text-ink">{label}</span>
        {hint ? <span className="text-[12px] text-ink-3">{hint}</span> : null}
      </span>
    </label>
  );
}
