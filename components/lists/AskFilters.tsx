"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askFiltersAction } from "@/app/(app)/lists/actions";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { LEVEL_LABEL, LIST_LEVELS, LIST_PRODUCTS, LIST_SOURCES, type ListFilters, type ListProduct, PRODUCT_LABEL, sentenceFor, SOURCE_LABEL } from "@/lib/lists/filters";

/**
 * Plain-language filters. A question is turned into the same three filters the builder has.
 * The reading is shown as a sentence with its choices open to change, and nothing is built
 * until the person says to use it.
 */
export function AskFilters({ weekNumber, products }: { weekNumber: number; products: readonly ListProduct[] }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [read, setRead] = useState<{ filters: ListFilters; understood: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const ask = () =>
    start(async () => {
      const result = await askFiltersAction(question);
      if (result.ok) {
        setRead({ filters: result.filters, understood: result.understood });
        setError(null);
      } else {
        setRead(null);
        setError(result.error);
      }
    });
  const change = (patch: Partial<ListFilters>) => {
    if (read) setRead({ ...read, filters: { ...read.filters, ...patch, ...(patch.source && patch.source !== "keep" ? { level: "any" as const } : {}) } });
  };
  const use = () => {
    if (!read) return;
    const p = new URLSearchParams();
    if (read.filters.source !== LIST_SOURCES[0]) p.set("source", read.filters.source);
    if (read.filters.product !== LIST_PRODUCTS[0]) p.set("product", read.filters.product);
    if (read.filters.source === "keep" && read.filters.level !== LIST_LEVELS[0]) p.set("level", read.filters.level);
    const text = p.toString();
    setRead(null);
    setQuestion("");
    router.push(text ? `/lists/new?${text}` : "/lists/new");
  };

  return (
    <section className="flex flex-col gap-4 rounded-panel border border-rule bg-sheet px-5 py-4" aria-label="Describe the list" data-testid="ask-filters">
      <form
        className="flex flex-col gap-3 rail:flex-row rail:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <TextField
          label="Describe who the list is for"
          hint="Only your words and the names of the filters are sent to the assistant. Never a player."
          placeholder="Very likely Keep players who bet on sports"
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" disabled={pending || question.trim().length < 3} data-testid="ask-submit" className="rail:mb-[22px]">
          {pending ? "Reading" : "Turn into filters"}
        </Button>
      </form>
      {error ? (
        <p role="alert" data-testid="ask-error" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          {error}
        </p>
      ) : null}
      {read ? (
        <div className="flex flex-col gap-3 border-t border-rule pt-4" data-testid="ask-reading">
          <p>
            <span className="text-ink-2">Read as: </span>
            <span className="font-medium" data-testid="ask-sentence">{sentenceFor(read.filters, weekNumber)}</span>
          </p>
          {read.understood ? null : (
            <p className="text-[13px] font-medium" data-testid="ask-partial">
              Part of that is not something the filters can say. This is the closest they come. Check it before using it.
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">
            <Select label="Who" options={LIST_SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] }))} value={read.filters.source} onValueChange={(v) => change({ source: v as ListFilters["source"] })} testId="ask-source" />
            <Select label="Product" options={products.map((s) => ({ value: s, label: PRODUCT_LABEL[s] }))} value={read.filters.product} onValueChange={(v) => change({ product: v as ListFilters["product"] })} testId="ask-product" />
            {read.filters.source === "keep" ? (
              <Select label="Keep level" options={LIST_LEVELS.map((s) => ({ value: s, label: LEVEL_LABEL[s] }))} value={read.filters.level} onValueChange={(v) => change({ level: v as ListFilters["level"] })} testId="ask-level" />
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={use} data-testid="ask-use">
              Use these filters
            </Button>
            <Button variant="quiet" onClick={() => setRead(null)}>
              Discard
            </Button>
            <span className="text-[13px] text-ink-2">Nothing is built until you use them. The lock still decides who is held back.</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
