"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

export interface DraftVersion {
  languageId: string;
  label: string;
  text: string;
}

/**
 * One message draft: the text, the languages it can be had in, and a button that copies it.
 * Londa sends nothing. A language without an approved wording is named and cannot be chosen.
 */
export function CopyDraft({ title, texts, waiting, testId }: { title: string; texts: readonly DraftVersion[]; waiting: ReadonlyArray<{ id: string; label: string }>; testId: string }) {
  const [chosen, setChosen] = useState(texts[0]?.languageId ?? "en");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = texts.find((t) => t.languageId === chosen) ?? texts[0];
  if (!shown) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.text);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <p className="text-[13px] font-medium">{title}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
        {texts.length > 1 ? (
          <div role="group" aria-label="Language of the draft" className="flex flex-wrap gap-1.5">
            {texts.map((t) => (
              <Button
                key={t.languageId}
                size="sm"
                variant={t.languageId === shown.languageId ? "primary" : "secondary"}
                aria-pressed={t.languageId === shown.languageId}
                data-language={t.languageId}
                data-usable="true"
                onClick={() => {
                  setChosen(t.languageId);
                  setCopied(false);
                }}
              >
                {t.label}
              </Button>
            ))}
          </div>
        ) : (
          <span className="font-medium text-ink" data-language={shown.languageId} data-usable="true">
            {shown.label}
          </span>
        )}
        {waiting.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-ink-3" aria-label="Languages that cannot be used yet">
            {waiting.map((l) => (
              <li key={l.id} data-language={l.id} data-usable="false">
                {l.label}: awaiting review by a first-language speaker
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="rounded-panel border border-rule bg-sheet-2 px-3 py-2 text-[14px] leading-[1.5] select-all" data-testid="draft-text" lang={shown.languageId}>
        {shown.text}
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
