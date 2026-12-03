"use client";

import { Upload } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { buttonClass } from "@/components/ui/Button";
import { cx } from "@/lib/cx";

/**
 * Londa's file picker: a drop area with its own button. The browser's file control is there for
 * the keyboard and for screen readers, but it is never what is seen.
 */
export function FileDrop({
  label,
  hint,
  accept,
  multiple,
  disabled,
  onFiles,
}: {
  label: string;
  hint: string;
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const give = (list: FileList | null) => {
    const files = list ? Array.from(list) : [];
    if (files.length > 0) onFiles(files);
    if (input.current) input.current.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) give(e.dataTransfer.files);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cx(
        "flex flex-col items-start gap-3 rounded-panel border border-rule-strong px-5 py-6 transition-colors duration-[120ms]",
        over ? "border-blue bg-blue-soft" : "bg-sheet-2",
        disabled && "opacity-60",
      )}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[15px] font-semibold">
          {label}
        </label>
        <p id={`${id}-hint`} className="max-w-[560px] text-[13px] text-ink-2">
          {hint}
        </p>
      </div>
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(e) => give(e.target.files)}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        aria-hidden="true"
        className={cx(buttonClass("primary"), "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue", disabled ? "cursor-not-allowed" : "cursor-pointer")}
      >
        <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
        Choose files
      </label>
    </div>
  );
}
