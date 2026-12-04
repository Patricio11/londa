import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "quiet";
type Size = "md" | "sm";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-panel border font-medium whitespace-nowrap " +
  "transition-colors duration-[120ms] disabled:cursor-not-allowed disabled:opacity-50 print:hidden";

const VARIANT: Record<Variant, string> = {
  primary: "border-action bg-action text-on-action hover:border-action-press hover:bg-action-press",
  secondary: "border-rule-strong bg-sheet text-blue hover:bg-blue-soft",
  quiet: "border-transparent bg-transparent text-ink-2 hover:bg-sheet-2 hover:text-ink",
};

// Targets are at least 40px tall (DESIGN.md 10).
const SIZE: Record<Size, string> = {
  md: "h-10 px-4 text-[14px]",
  sm: "h-10 px-3 text-[13px]",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string): string {
  return cx(BASE, VARIANT[variant], SIZE[size], extra);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

/** A link that looks like a button. Used when the action is to go somewhere. */
export function LinkButton({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; children: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}
