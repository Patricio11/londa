"use client";

import * as Radix from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { useId } from "react";
import { cx } from "@/lib/cx";

export interface SelectOption {
  value: string;
  label: string;
}

/**
 * Londa's select: a listbox drawn from our tokens, never the browser's dropdown. With `name` it
 * takes part in a form like any field.
 */
export function Select({
  label,
  labelHidden,
  name,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder = "Choose",
  className,
  testId,
}: {
  label: string;
  labelHidden?: boolean;
  name?: string;
  options: readonly SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5 print:hidden", className)}>
      <label id={`${id}-label`} htmlFor={id} className={cx("text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase", labelHidden && "sr-only")}>
        {label}
      </label>
      <Radix.Root name={name} value={value} defaultValue={defaultValue} onValueChange={onValueChange}>
        <Radix.Trigger
          id={id}
          aria-labelledby={`${id}-label ${id}`}
          data-testid={testId}
          className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-panel border border-rule-strong bg-sheet px-3 text-left text-[14px] text-ink transition-colors duration-[120ms] hover:border-ink-3 data-[placeholder]:text-ink-3"
        >
          <span className="truncate">
            <Radix.Value placeholder={placeholder} />
          </span>
          <Radix.Icon>
            <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="text-ink-3" />
          </Radix.Icon>
        </Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            position="popper"
            sideOffset={4}
            className="z-50 max-h-[min(320px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-panel border border-rule-strong bg-sheet text-[14px] text-ink shadow-float"
          >
            <Radix.Viewport className="p-1">
              {options.map((o) => (
                <Radix.Item
                  key={o.value}
                  value={o.value}
                  className="flex min-h-10 items-center gap-2 rounded-tag py-1 pr-3 pl-2 outline-none select-none data-[highlighted]:bg-blue-soft data-[highlighted]:text-blue"
                >
                  <span className="flex w-4 shrink-0 justify-center">
                    <Radix.ItemIndicator>
                      <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                    </Radix.ItemIndicator>
                  </span>
                  <Radix.ItemText>{o.label}</Radix.ItemText>
                </Radix.Item>
              ))}
            </Radix.Viewport>
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </div>
  );
}
