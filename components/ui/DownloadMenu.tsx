"use client";

import * as Radix from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Download, FileCode, FileSpreadsheet, FileText, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/components/ui/Button";
import { MenuContent, MenuLabel } from "@/components/ui/Menu";
import { cx } from "@/lib/cx";

export type DownloadFormat = "pdf" | "xlsx" | "csv";

const FORMAT: Record<DownloadFormat, { name: string; icon: typeof FileText }> = {
  pdf: { name: "PDF", icon: FileText },
  xlsx: { name: "Excel", icon: FileSpreadsheet },
  csv: { name: "CSV", icon: FileCode },
};

export interface DownloadOption {
  format: DownloadFormat;
  /** What this file is for, in a few words: "A4, to print or keep". */
  note: string;
}

/** The file name the server gave, or a plain one. */
function nameFrom(disposition: string | null, fallback: string): string {
  const m = /filename="([^"]+)"/.exec(disposition ?? "");
  return m?.[1] ?? fallback;
}

/**
 * One button that downloads a file in the format chosen. The file is fetched first, so the
 * button can say it is being made and, when the server refuses (stale data, no PDF printer),
 * show the server's own words instead of saving an error page as a file.
 */
export function DownloadMenu({
  href,
  options,
  label = "Download",
  variant = "secondary",
  testId = "download",
  align = "end",
}: {
  /** The route; the format is added as ?format=. */
  href: string;
  options: DownloadOption[];
  label?: string;
  variant?: "primary" | "secondary";
  testId?: string;
  /** Which side the button sits on, so the menu and any message line up with it. */
  align?: "start" | "end";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<DownloadFormat | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function fetchFile(format: DownloadFormat) {
    setBusy(format);
    setProblem(null);
    try {
      const url = `${href}${href.includes("?") ? "&" : "?"}format=${format}`;
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        setProblem((await response.text()) || "That file could not be made. Try again.");
        return;
      }
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = nameFrom(response.headers.get("content-disposition"), `londa.${format}`);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      // The download is now in the audit log, and a promo list's export count has moved.
      router.refresh();
    } catch {
      setProblem("That file could not be fetched. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cx("flex flex-col gap-2 print:hidden", align === "end" ? "items-end" : "items-start")}>
      <Radix.Root>
        <Radix.Trigger className={buttonClass(variant)} disabled={busy !== null} aria-busy={busy !== null} data-testid={testId}>
          {busy ? <LoaderCircle aria-hidden="true" size={16} strokeWidth={1.75} className="animate-spin" /> : <Download aria-hidden="true" size={16} strokeWidth={1.75} />}
          {busy ? `Making the ${FORMAT[busy].name}` : label}
          {busy ? null : <ChevronDown aria-hidden="true" size={16} strokeWidth={1.75} />}
        </Radix.Trigger>
        <MenuContent className="min-w-[272px]" align={align}>
          <MenuLabel>Download as</MenuLabel>
          {options.map((o) => {
            const { name, icon: Icon } = FORMAT[o.format];
            return (
              <Radix.Item
                key={o.format}
                onSelect={() => void fetchFile(o.format)}
                data-testid={`${testId}-${o.format}`}
                className={cx(
                  "flex min-h-12 items-center gap-3 rounded-tag px-3 py-2 outline-none select-none",
                  "data-[highlighted]:bg-blue-soft data-[highlighted]:text-blue",
                )}
              >
                <Icon aria-hidden="true" size={18} strokeWidth={1.5} className="shrink-0" />
                <span className="flex flex-col leading-tight">
                  <span className="font-medium">{name}</span>
                  <span className="text-[12px] text-ink-2">{o.note}</span>
                </span>
              </Radix.Item>
            );
          })}
        </MenuContent>
      </Radix.Root>
      {problem ? (
        <p role="alert" className="max-w-[420px] rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 text-[13px] font-medium" data-testid={`${testId}-problem`}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}
