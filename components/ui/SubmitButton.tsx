"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";

/** The button of a form whose action takes a moment: it says so while the action runs, and cannot be pressed twice. */
export function SubmitButton({ children, working }: { children: ReactNode; working: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending}>
      {pending ? working : children}
    </Button>
  );
}
