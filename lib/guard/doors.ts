// Every door a set of players can leave by for contact (ROADMAP.md Phase 5.4). The every-door
// test walks this list and checks that no locked or unconsented player comes out of any of
// them. A new list, export or draft that can reach a player is a new door: add it here, or the
// test that counts the doors fails.

import { sql } from "@/db/client";
import type { RunRecord } from "@/db/queries/work";
import { askPromotable } from "@/lib/api/promotable";
import { buildList, LIST_LEVELS, LIST_PRODUCTS, LIST_SOURCES } from "@/lib/lists/build";
import { exportList, listSaved } from "@/lib/lists/saved";
import { keepDraftsFor } from "@/lib/messages/draft";
import { contactRefusal } from "@/lib/work/contact";
import { buildWeek } from "@/lib/work/view";
import type { Week } from "@/lib/week";

export interface Door {
  id: string;
  /** What comes out of it, in words. */
  what: string;
  /** The files that hold the door. A file that decides who may be contacted must be named by one door. */
  files: readonly string[];
  /** Every player code that can come out of the door, as things stand. */
  codes(orgId: string, week: Week, run: RunRecord, now: Date): Promise<string[]>;
}

export const DOORS: readonly Door[] = [
  {
    id: "keep.rows",
    what: "The Keep rows that offer Mark contacted, on the Desk and on the Keep list",
    files: ["lib/work/view.ts"],
    codes: async (orgId, week, _run, now) => (await buildWeek(orgId, ["operator_admin"], week, now)).keep.filter((r) => !r.noConsent && !r.comparison && !r.notPromoted).map((r) => r.code),
  },
  {
    id: "keep.mark_contacted",
    what: "The server action that records a contact, asked about every player the operator has",
    files: ["lib/work/contact.ts", "app/(app)/work/actions.ts"],
    codes: async (orgId, week, _run, now) => {
      const players = await sql<Array<{ code: string }>>`
        select player_code as code from players where org_id = ${orgId}
        union select player_code from run_players where org_id = ${orgId}`;
      const out: string[] = [];
      for (const p of players) if ((await contactRefusal(orgId, week.id, p.code, now)) === null) out.push(p.code);
      return out;
    },
  },
  {
    id: "lists.preview",
    what: "The promo list builder, for every combination of its filters",
    files: ["lib/lists/build.ts", "app/(app)/lists/new/page.tsx"],
    codes: async (orgId, week, run, now) => {
      const out = new Set<string>();
      for (const source of LIST_SOURCES) {
        for (const product of LIST_PRODUCTS) {
          for (const level of source === "keep" ? LIST_LEVELS : (["any"] as const)) {
            for (const code of (await buildList(orgId, { source, product, level }, week, run, now)).included) out.add(code);
          }
        }
      }
      return [...out];
    },
  },
  {
    id: "lists.export",
    what: "The file every saved promo list exports",
    files: ["lib/lists/saved.ts", "app/(app)/lists/[id]/export/route.ts", "app/(app)/lists/[id]/page.tsx", "app/(app)/lists/actions.ts"],
    codes: async (orgId, _week, _run, now) => {
      const out = new Set<string>();
      for (const list of await listSaved(orgId)) {
        const file = await exportList(orgId, list, now);
        if (file.ok) for (const code of file.codes) out.add(code);
      }
      return [...out];
    },
  },
  {
    id: "api.promotable",
    what: "The answer an operator's own system is given when it asks whether a player may be promoted to, asked about every player the operator has",
    files: ["lib/api/promotable.ts", "app/api/v1/promotable/route.ts"],
    codes: async (orgId, _week, _run, now) => {
      const players = await sql<Array<{ code: string }>>`
        select player_code as code from players where org_id = ${orgId}
        union select player_code from run_players where org_id = ${orgId}`;
      const asked = await askPromotable(orgId, [...players.map((p) => p.code), "NO-SUCH-PLAYER"], now);
      return asked.answers.filter((a) => a.promotable).map((a) => a.player);
    },
  },
  {
    id: "messages.draft",
    what: "The Keep message drafts on a player's page, asked about every player the operator has",
    files: ["lib/messages/draft.ts"],
    codes: async (orgId, week, _run, now) => {
      const players = await sql<Array<{ code: string }>>`
        select player_code as code from players where org_id = ${orgId}
        union select player_code from run_players where org_id = ${orgId}`;
      const out: string[] = [];
      for (const p of players) if ((await keepDraftsFor(orgId, week.id, p.code, "Door test", now)).length > 0) out.push(p.code);
      return out;
    },
  },
];
