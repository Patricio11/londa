// What a file's columns hold, read once from its first rows when it is uploaded (Phase 10A.7). The
// profile lets columns be matched by what their values look like, and each column be read in its
// own layout. Only shapes are kept, and the words of columns with few of them (a product, a
// status): never a column of player codes, amounts or free text.

import { meaningOf } from "@/lib/import/map";
import { guessMoneyUnit, guessTimeLayout, type MoneyGuess, readBool, readMoney, type TimeGuess } from "@/lib/import/read";

export interface ColumnProfile {
  /** Values seen that were not empty. */
  filled: number;
  /** Shares of the values seen that read as a number (rand or cents), a whole number, and a yes or no. */
  numberShare: number;
  integerShare: number;
  boolShare: number;
  /** The time layout most of the values are in, when most are times. */
  time: TimeGuess | null;
  /** Rand or cents, for a column of numbers. */
  money: MoneyGuess | null;
  /** Every different value, when the column has no more than MAX_DISTINCT of them and they repeat. Null otherwise. */
  distinct: string[] | null;
  /** Up to three values, kept only when they are times or numbers, for the Match step's examples. */
  examples: string[];
}

export interface FileProfile {
  /** Rows read for the profile. */
  rows: number;
  columns: Record<string, ColumnProfile>;
}

export const PROFILE_ROWS = 20_000;
export const MAX_DISTINCT = 60;
const SAMPLE = 400;

/** Times and numbers only: a value that could be a name or a phone number is never kept as an example. */
const SHAPE_ONLY = /^(?:[\d\s.,:\-/+()]|t|z|r|zar|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm)*$/i;

/** Builds the profile from rows as they are read. Pure: the caller reads the file. */
export class Profiler {
  private rows = 0;
  private readonly cols = new Map<string, { filled: number; sample: string[]; distinct: Set<string> | null; number: number; integer: number; bool: number }>();

  constructor(private readonly headers: readonly string[]) {
    for (const h of headers) this.cols.set(h, { filled: 0, sample: [], distinct: new Set(), number: 0, integer: 0, bool: 0 });
  }

  row(record: Record<string, string>): void {
    this.rows += 1;
    for (const h of this.headers) {
      const v = (record[h] ?? "").trim();
      if (v === "") continue;
      const c = this.cols.get(h)!;
      c.filled += 1;
      if (c.sample.length < SAMPLE) c.sample.push(v);
      if (c.distinct) {
        c.distinct.add(v);
        if (c.distinct.size > MAX_DISTINCT) c.distinct = null;
      }
      if (readMoney(v, "rands") !== null) c.number += 1;
      if (/^\d+$/.test(v.replace(/[\s,]/g, ""))) c.integer += 1;
      if (readBool(v) !== null) c.bool += 1;
    }
  }

  finish(zone?: string): FileProfile {
    const columns: Record<string, ColumnProfile> = {};
    for (const [h, c] of this.cols) {
      const share = (n: number) => (c.filled === 0 ? 0 : n / c.filled);
      const numberShare = share(c.number);
      // A column of plain numbers is a time only when its name says so: 46000 is as likely rand as a day in 2025.
      const guessed = guessTimeLayout(c.sample, zone);
      const numeric = guessed && (guessed.layout === "excel" || guessed.layout === "epoch_s" || guessed.layout === "epoch_ms");
      const timeWord = meaningOf(h).some((w) => ["at", "start", "end", "settled", "placed", "registered"].includes(w));
      const time = numeric && !timeWord ? null : guessed;
      columns[h] = {
        filled: c.filled,
        numberShare,
        integerShare: share(c.integer),
        boolShare: share(c.bool),
        time,
        money: numberShare >= 0.9 ? guessMoneyUnit(h, c.sample) : null,
        // Words that repeat: a product or a status. A column where most values are new (a name, a note) keeps none.
        distinct: c.distinct && c.filled >= 2 * c.distinct.size ? [...c.distinct].sort() : null,
        // Three different values, so the examples show the range of the column, not one value three times.
        examples: (time || numberShare >= 0.9) && c.sample.every((v) => SHAPE_ONLY.test(v)) ? [...new Set(c.sample)].slice(0, 3) : [],
      };
    }
    return { rows: this.rows, columns };
  }
}
