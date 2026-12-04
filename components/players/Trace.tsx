import { SIGNAL_NAME } from "@/lib/engine/rules";
import { PRODUCT_LABEL, productOf } from "@/lib/engine/products";
import { duration } from "@/lib/engine/reasons";
import type { SignalId } from "@/lib/engine/types";
import { cx } from "@/lib/cx";
import { formatDayWithYear, formatRands } from "@/lib/format";
import type { TraceMark, TraceRow } from "@/lib/work/trace";

const METHOD: Record<string, string> = {
  card: "Card", instant_eft: "Instant EFT", voucher: "Voucher", bank_transfer: "Bank transfer", wallet: "Wallet", branch_cash: "Cash at a branch", other: "Other method",
};
const LIMIT: Record<string, string> = { deposit_daily: "Daily deposit limit", deposit_monthly: "Monthly deposit limit", stake: "Stake limit", session: "Session limit" };
const plain = (v: string | null) => (v ?? "").replaceAll("_", " ");
const money = (cents: number) => formatRands(cents, { cents: true });

function timeOf(at: number): string {
  const d = new Date(at + 2 * 60 * 60 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** What a row says: the event, and the detail beside it. */
function wording(r: TraceRow): { what: string; detail: string } {
  switch (r.kind) {
    case "deposit":
      return { what: "Deposit", detail: `${METHOD[r.a ?? ""] ?? plain(r.a)}${r.b === "success" ? "" : r.b === "declined" ? ", declined" : ", failed"}` };
    case "bet": {
      const outcome = r.cents2 === null ? "not settled" : r.cents2 > 0 ? "won" : "lost";
      return { what: "Bet", detail: `${PRODUCT_LABEL[productOf(r.a)]}, ${r.b ?? ""}, ${outcome}` };
    }
    case "payout":
      return { what: "Win paid", detail: r.b ?? "" };
    case "withdrawal":
      return { what: "Withdrawal asked for", detail: "" };
    case "wd_paid":
      return { what: "Withdrawal paid out", detail: "" };
    case "wd_cancelled":
      return { what: "Withdrawal cancelled", detail: "By the player. The money went back to the balance." };
    case "wd_rejected":
      return { what: "Withdrawal rejected", detail: "By the operator. The money went back to the balance." };
    case "bonus":
      return { what: "Bonus", detail: plain(r.a) };
    case "bonus_met":
      return { what: "Bonus wagering met", detail: plain(r.a) };
    case "limit": {
      const was = r.cents === null ? "none" : money(r.cents);
      const now = r.cents2 === null ? "removed" : money(r.cents2);
      return { what: "Limit changed", detail: `${LIMIT[r.a ?? ""] ?? plain(r.a)}: ${was} to ${now}` };
    }
    case "missed":
      return { what: "No bet", detail: `${r.a ?? "The usual market"} ran this day` };
    case "session": {
      const minutes = r.startedAt != null ? (r.at - r.startedAt) / 60_000 : 0;
      const rounds = r.rounds ?? 0;
      const each = rounds > 0 && r.cents !== null ? `, ${rounds.toLocaleString("en-ZA").replaceAll(",", " ")} rounds at ${money(Math.round(r.cents / rounds))}` : "";
      const from = r.startedAt != null ? `, from ${timeOf(r.startedAt)}` : "";
      return { what: "Game session", detail: `${r.a ?? ""}, ${PRODUCT_LABEL[productOf(r.b)].toLowerCase()}, ${duration(minutes)}${from}${each}, staked ${money(r.cents ?? 0)}` };
    }
  }
}

function Amount({ row }: { row: TraceRow }) {
  if (row.moveCents !== 0) return <span>{row.moveCents > 0 ? `+${money(row.moveCents)}` : money(row.moveCents)}</span>;
  // A deposit that failed and a withdrawal paid out moved nothing in the estimate. The amount is shown, quietly.
  if ((row.kind === "deposit" || row.kind === "wd_paid") && row.cents !== null) return <span className="text-ink-3">{money(row.cents)}</span>;
  return null;
}

function markLabel(m: TraceMark): string {
  return SIGNAL_NAME[m.signalId as SignalId] ?? m.signalId;
}

/**
 * The trace. Newest day first. The margin on the left carries the flags, each beside the rows
 * that raised it. A wide trace has columns. A narrow one stacks each row and keeps its margin.
 */
export function Trace({ rows }: { rows: readonly TraceRow[] }) {
  const days = new Map<number, TraceRow[]>();
  for (const r of rows.toReversed()) days.set(r.day, [...(days.get(r.day) ?? []), r]);

  return (
    <div className="@container" data-testid="trace">
      <div className="hidden border-b border-rule bg-sheet-2 text-[12px] font-medium text-ink-2 @[620px]:flex" aria-hidden="true">
        <span className="w-[140px] shrink-0 px-3 py-2">Flag</span>
        <span className="w-[56px] shrink-0 py-2">Time</span>
        <span className="flex-1 py-2">What happened</span>
        <span className="w-[112px] shrink-0 py-2 text-right">Amount</span>
        <span className="w-[124px] shrink-0 py-2 pr-4 text-right">Est. balance</span>
      </div>
      <ol className="flex flex-col">
        {[...days.entries()].map(([day, list]) => (
          <li key={day}>
            <h3 className="border-b border-rule bg-sheet-2/60 py-1.5 pr-4 pl-10 font-mono text-[12px] font-medium text-ink-2 @[620px]:pl-[152px]">
              {formatDayWithYear(day)}
            </h3>
            <ul className="flex flex-col">
              {list.map((r, i) => {
                const { what, detail } = wording(r);
                const marked = r.marks.length > 0;
                return (
                  <li
                    key={`${r.at}-${r.kind}-${i}`}
                    data-testid="trace-row"
                    data-kind={r.kind}
                    data-marks={r.marks.map((m) => m.signalId).join(" ")}
                    className={cx("flex items-stretch border-b border-rule", marked && "bg-sheet-2/50")}
                  >
                    {/* The margin: a mark for each flag this row raised, and on a wide trace its name. */}
                    <div className="flex w-7 shrink-0 flex-col gap-1 bg-sheet-2 px-3 py-2.5 @[620px]:w-[140px]">
                      {r.marks.map((m) => (
                        <span key={m.signalId} className="flex items-center gap-2 text-[12px] leading-[1.3] font-medium">
                          <span aria-hidden="true" className={cx("h-3 w-[3px] shrink-0 rounded-full", m.list === "keep" ? "bg-ochre" : "bg-clay")} />
                          <span className="hidden @[620px]:inline" data-testid="trace-mark">{markLabel(m)}</span>
                        </span>
                      ))}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-x-0 gap-y-0.5 py-2 pr-4 pl-3 @[620px]:flex-row @[620px]:items-baseline @[620px]:pl-0">
                      {marked ? (
                        <p className="text-[12px] font-medium @[620px]:hidden">Flag: {r.marks.map(markLabel).join(", ")}</p>
                      ) : null}
                      <div className="flex min-w-0 flex-1 items-baseline">
                        <span className="w-[56px] shrink-0 font-mono text-[12px] text-ink-3">{r.kind === "missed" ? "" : timeOf(r.at)}</span>
                        <p className="min-w-0 flex-1">
                          <span className="font-medium">{what}</span>
                          {detail ? <span className="ml-2 text-[13px] text-ink-2">{detail}</span> : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-baseline justify-between gap-4 pl-[56px] font-mono text-[13px] @[620px]:pl-0">
                        <span className="@[620px]:w-[112px] @[620px]:text-right">
                          <Amount row={r} />
                        </span>
                        <span className="text-ink-2 @[620px]:w-[108px] @[620px]:text-right">
                          <span className="font-sans text-[12px] text-ink-3 @[620px]:hidden">Est. balance </span>
                          {money(r.balanceCents)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
