// The sample files written the way another betting platform might export them (Phase 10A.7): its
// own column names, semicolons, day-first local times, rand with a decimal comma, Y and N, and its
// own words for products, methods and statuses. The same rows, so an import of either shape must
// end in the same figures. Pure: text in, text out.

import { HEADERS, type SampleFile } from "@/lib/sample/csv";

/** The other platform's column names, in the order of HEADERS. */
export const OPERATOR_HEADERS: Record<SampleFile, readonly string[]> = {
  players: [
    "Customer No", "Signup Date", "Account Status", "Marketing Consent", "Consent Channel", "Consent Date", "Self Exclusion Flag",
    "Exclusion Requested Date", "Exclusion Applied Date", "Exclusion End Date", "Timeout Until", "Daily Deposit Limit (ZAR)",
    "Monthly Deposit Limit (ZAR)",
  ],
  deposits: ["Transaction Ref", "Customer No", "Transaction Date", "Amount (ZAR)", "Payment Method", "Result"],
  withdrawals: ["Withdrawal Ref", "Customer No", "Request Date", "Amount (ZAR)", "Withdrawal Status", "Processed Date"],
  bets: ["Ticket No", "Customer No", "Bet Date", "Vertical", "Event", "Stake (ZAR)", "Return (ZAR)", "Settlement Date", "Bonus Bet", "Game Code"],
  games: ["Game Code", "Game Title", "Category", "Studio"],
  sessions: [
    "Session Ref", "Customer No", "Game Code", "Start Time", "End Time", "Spins", "Total Wagered (ZAR)", "Total Won (ZAR)",
    "Bonus Wagered (ZAR)", "Max Bet (ZAR)",
  ],
  bonuses: ["Bonus Ref", "Customer No", "Awarded Date", "Bonus Type", "Amount (ZAR)", "Wagering Complete Date"],
  limits: ["Customer No", "Change Date", "Limit Type", "Previous Value", "New Value"],
  sends: ["Message Ref", "Customer No", "Sent Date", "Medium", "Campaign", "Message Type"],
};

/** The other platform's words for Londa's values. "PayShap" is one Londa does not know: the admin says what it is. */
export const OPERATOR_WORDS: Record<string, Record<string, string>> = {
  product: {
    sports: "Sportsbook", horse_racing: "Horse Racing", lucky_numbers: "Lotto", virtual_sports: "Virtuals", slots: "Video Slots",
    live_casino: "Live Dealer", table_games: "RNG Table", crash_instant: "Crash Games", other: "Other",
  },
  method: { card: "Visa/Mastercard", instant_eft: "PayShap", voucher: "1Voucher", bank_transfer: "Bank Transfer", wallet: "Skrill", branch_cash: "Cash at Branch", other: "Other" },
  deposit_status: { success: "Approved", failed: "Timed Out", declined: "Declined" },
  withdrawal_status: { paid: "Paid Out", cancelled_by_player: "Reversed by Player", rejected: "Rejected", pending: "Processing" },
  player_status: { active: "Open", closed: "Closed", suspended: "Frozen" },
  channel: { sms: "SMS", whatsapp: "WhatsApp", email: "E-mail", app: "In App", push: "Push Notification", none: "N/A", other: "Other" },
  limit_kind: { deposit_daily: "Daily Deposit Limit", deposit_monthly: "Monthly Deposit Limit", stake: "Max Bet", session: "Session Limit" },
  purpose: { marketing: "Promotional", service: "Transactional" },
  bool: { true: "Y", false: "N" },
};

type Shape = "time" | "rand" | "bool" | `word:${string}` | "keep";

/** How each standard column is rewritten. */
const SHAPES: Record<SampleFile, Record<string, Shape>> = {
  players: {
    registered_at: "time", status: "word:player_status", marketing_opt_in: "bool", opt_in_channel: "word:channel", opt_in_at: "time", self_excluded: "bool",
    exclusion_requested_at: "time", exclusion_applied_at: "time", exclusion_ends_at: "time", break_until: "time",
    deposit_limit_daily_cents: "rand", deposit_limit_monthly_cents: "rand",
  },
  deposits: { at: "time", amount_cents: "rand", method: "word:method", status: "word:deposit_status" },
  withdrawals: { requested_at: "time", amount_cents: "rand", status: "word:withdrawal_status", completed_at: "time" },
  bets: { placed_at: "time", product: "word:product", stake_cents: "rand", payout_cents: "rand", settled_at: "time", funded_by_bonus: "bool" },
  games: { product: "word:product" },
  sessions: { started_at: "time", ended_at: "time", staked_cents: "rand", won_cents: "rand", bonus_staked_cents: "rand", max_stake_cents: "rand" },
  bonuses: { granted_at: "time", amount_cents: "rand", wagering_met_at: "time" },
  limits: { at: "time", kind: "word:limit_kind", old_value: "rand", new_value: "rand" },
  sends: { sent_at: "time", channel: "word:channel", purpose: "word:purpose" },
};

/** "2026-11-28T22:47:05+02:00" as "28/11/2026 22:47:05": the wall clock in South Africa, no offset. */
function localTime(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})\+02:00$/.exec(iso);
  if (!m) throw new Error(`The sample wrote a time Londa did not expect: ${iso}`);
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}`;
}

/** 150000 cents as "1 500,00". */
function rand(cents: string): string {
  const n = Number(cents);
  const whole = Math.floor(Math.abs(n) / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${whole},${String(Math.abs(n) % 100).padStart(2, "0")}`;
}

function cell(value: string): string {
  return /[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Splits one line of a standard sample file. Only the campaign can be quoted, and only for a comma. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** One standard sample file, rewritten in the other platform's shape. */
export function reshape(file: SampleFile, text: string): string {
  const names = HEADERS[file].split(",");
  const lines = text.split(/\r?\n/).filter((l) => l !== "");
  const out = [OPERATOR_HEADERS[file].map(cell).join(";")];
  for (const line of lines.slice(1)) {
    const values = cells(line);
    out.push(
      names
        .map((name, i) => {
          const v = values[i] ?? "";
          const shape = SHAPES[file][name] ?? "keep";
          if (v === "" || shape === "keep") return cell(v);
          if (shape === "time") return localTime(v);
          if (shape === "rand") return rand(v);
          if (shape === "bool") return OPERATOR_WORDS.bool![v] ?? v;
          const word = OPERATOR_WORDS[shape.slice(5)]?.[v];
          if (word === undefined) throw new Error(`No word for ${v} in ${shape}`);
          return cell(word);
        })
        .join(";"),
    );
  }
  return `${out.join("\n")}\n`;
}
