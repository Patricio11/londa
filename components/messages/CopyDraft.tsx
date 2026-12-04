"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { AWAITING_REVIEW, LANGUAGES } from "@/lib/messages/templates";

/**
 * One message draft: the text, the languages it could be in, and a button that copies it.
 * Londa sends nothing. A language without an approved wording is shown and cannot be chosen.
 */
export function CopyDraft({ title, text, testId }: { title: string; text: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <p className="text-[13px] font-medium">{title}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]" aria-label="Languages">
        {LANGUAGES.map((l) => (
          <li key={l.id} data-language={l.id} data-usable={l.reviewer ? "true" : "false"} className={l.reviewer ? "font-medium text-ink" : "text-ink-3"}>
            {l.label}
            {l.reviewer ? "" : `: ${AWAITING_REVIEW.toLowerCase()}`}
          </li>
        ))}
      </ul>
      <p className="rounded-panel border border-rule bg-sheet-2 px-3 py-2 text-[14px] leading-[1.5] select-all" data-testid="draft-text">
        {text}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={copy} size="sm" data-testid="copy-draft">
          {copied ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.5} aria-hidden="true" />}
          {copied ? "Copied" : "Copy the text"}
        </Button>
        <span role="status" className="text-[13px] text-ink-2">
          {failed ? "The browser would not copy it. Select the text and copy it by hand." : copied ? "Paste it into your own sending tool. Londa sends nothing." : ""}
        </span>
      </div>
    </div>
  );
}
