import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/cx";

export const ICON_BUTTON_CLASS =
  "inline-flex h-10 w-10 shrink-0 items-center print:hidden justify-center rounded-panel text-ink-2 " +
  "transition-colors duration-[120ms] hover:bg-sheet-2 hover:text-ink " +
  "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** Read by screen readers. An icon-only button always has one. */
  label: string;
  children: ReactNode;
}

export function IconButton({ label, className, type = "button", children, ...rest }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} className={cx(ICON_BUTTON_CLASS, className)} {...rest}>
      {children}
    </button>
  );
}
