import { useId, type TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
}

/** Londa's multi-line field, for notes. */
export function TextArea({ label, hint, className, id, rows = 3, ...rest }: TextAreaProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={fieldId} className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={rows}
        aria-describedby={hint ? `${fieldId}-hint` : undefined}
        className="w-full resize-y rounded-panel border border-rule-strong bg-sheet px-3 py-2 text-[14px] leading-[1.45] text-ink transition-colors duration-[120ms] hover:border-ink-3"
        {...rest}
      />
      {hint ? (
        <p id={`${fieldId}-hint`} className="text-[12px] text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
