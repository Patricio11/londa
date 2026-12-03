import { useId, type InputHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** Hides the label from sight but keeps it for screen readers. */
  labelHidden?: boolean;
  hint?: string;
  error?: string;
}

export function TextField({ label, labelHidden, hint, error, className, id, ...rest }: TextFieldProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  const noteId = `${fieldId}-note`;
  const note = error ?? hint;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={fieldId}
        className={cx("text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase", labelHidden && "sr-only")}
      >
        {label}
      </label>
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cx(
          "h-10 w-full rounded-panel border bg-sheet px-3 text-[14px] text-ink transition-colors duration-[120ms]",
          error ? "border-clay" : "border-rule-strong hover:border-ink-3",
        )}
        {...rest}
      />
      {note ? (
        <p id={noteId} className={cx("text-[12px]", error ? "text-clay" : "text-ink-3")}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
