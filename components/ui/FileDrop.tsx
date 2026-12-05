"use client";

import { FileUp, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { buttonClass } from "@/components/ui/Button";
import { cx } from "@/lib/cx";

const carriesFiles = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/**
 * Londa's file picker: a drop area that looks like one, with a button for those who would
 * sooner choose. Files can be dragged from the desktop onto it. While a file is being dragged
 * anywhere over the window the area wakes up, so it is plain where to let go. The browser's
 * file control is there for the keyboard and for screen readers, but it is never what is seen.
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
  /** A file is being dragged somewhere over the window. */
  const [near, setNear] = useState(false);
  /** A file is being dragged over the area itself. */
  const [over, setOver] = useState(false);

  // The window tells us a drag has begun or ended. A file let go outside the area must not make
  // the browser open it and leave the page, so that is stopped here too.
  useEffect(() => {
    let depth = 0;
    const enter = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e)) return;
      depth += 1;
      setNear(true);
    };
    const leave = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setNear(false);
    };
    const end = (e: globalThis.DragEvent) => {
      if (carriesFiles(e)) e.preventDefault();
      depth = 0;
      setNear(false);
      setOver(false);
    };
    const hold = (e: globalThis.DragEvent) => {
      if (carriesFiles(e)) e.preventDefault();
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hold);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hold);
      window.removeEventListener("drop", end);
    };
  }, []);

  const give = (list: FileList | null) => {
    const files = list ? Array.from(list) : [];
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
    if (input.current) input.current.value = "";
  };

  // The button opens the browser's file window before this code has arrived, on a slow line. A
  // file chosen then raised its event with nobody listening, so it is picked up here, once.
  const waiting = useRef(give);
  useEffect(() => {
    waiting.current = give;
  });
  useEffect(() => {
    if (input.current?.files?.length) waiting.current(input.current.files);
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    setNear(false);
    if (!disabled) give(e.dataTransfer.files);
  };

  const active = !disabled && (over || near);

  return (
    <div
      data-testid="file-drop"
      data-dragging={over ? "over" : near ? "near" : "no"}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) {
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        // Moving onto a child is not leaving.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={onDrop}
      className={cx(
        "flex flex-col items-center gap-4 rounded-panel border-2 border-dashed px-5 py-10 text-center transition-colors duration-[120ms]",
        over ? "border-blue bg-blue-soft" : near ? "border-blue bg-sheet-2" : "border-rule-strong bg-sheet-2",
        disabled && "opacity-60",
      )}
    >
      <FileUp size={28} strokeWidth={1.5} aria-hidden="true" className={active ? "text-blue" : "text-ink-3"} />
      <div className="flex flex-col items-center gap-1">
        <label htmlFor={id} className="text-[16px] font-semibold">
          {over ? "Let go to upload" : label}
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
      <span className="-my-1.5 text-[13px] text-ink-3" aria-hidden="true">
        or
      </span>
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
