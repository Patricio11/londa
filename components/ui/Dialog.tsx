"use client";

import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { ICON_BUTTON_CLASS } from "@/components/ui/IconButton";

export const Dialog = Radix.Root;
export const DialogTrigger = Radix.Trigger;
export const DialogClose = Radix.Close;

/** Londa's dialog. Focus is trapped while it is open and returns to the trigger when it closes. */
export function DialogContent({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-40 bg-scrim" />
      <Radix.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-panel border border-rule-strong bg-sheet p-5 shadow-float">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Radix.Title className="text-[15px] font-semibold">{title}</Radix.Title>
            {description ? (
              <Radix.Description className="text-[13px] text-ink-2">{description}</Radix.Description>
            ) : null}
          </div>
          <Radix.Close aria-label="Close" className={ICON_BUTTON_CLASS + " -mt-2 -mr-2"}>
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
          </Radix.Close>
        </div>
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}
