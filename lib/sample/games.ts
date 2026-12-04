// The sample bookmaker's game list (ROADMAP.md Phase 10A, games.csv). Every name and provider
// here is invented. `pace` is rounds a minute, for the generator only: an export does not carry it.

import type { Product } from "@/lib/engine/products";

export interface SampleGame {
  game_id: string;
  game_name: string;
  product: Product;
  provider: string;
  /** Rounds a minute a player gets through. Not in the file. */
  pace: number;
}

export const GAMES = [
  { game_id: "SL-001", game_name: "Golden Savanna", product: "slots", provider: "Kestrel Games", pace: 8 },
  { game_id: "SL-002", game_name: "Rhino Riches", product: "slots", provider: "Kestrel Games", pace: 8 },
  { game_id: "SL-003", game_name: "Marula Fruits", product: "slots", provider: "Blue Crane Studios", pace: 9 },
  { game_id: "SL-004", game_name: "Starlight Gems", product: "slots", provider: "Blue Crane Studios", pace: 10 },
  { game_id: "SL-005", game_name: "Baobab Bonanza", product: "slots", provider: "Ubuntu Play", pace: 7 },
  { game_id: "LC-001", game_name: "Live Roulette", product: "live_casino", provider: "Table Bay Live", pace: 1.5 },
  { game_id: "LC-002", game_name: "Live Blackjack", product: "live_casino", provider: "Table Bay Live", pace: 1 },
  { game_id: "LC-003", game_name: "Live Wheel Show", product: "live_casino", provider: "Table Bay Live", pace: 0.8 },
  { game_id: "TG-001", game_name: "European Roulette", product: "table_games", provider: "Ubuntu Play", pace: 3 },
  { game_id: "TG-002", game_name: "Classic Blackjack", product: "table_games", provider: "Ubuntu Play", pace: 2.5 },
  { game_id: "CI-001", game_name: "Sky Rocket", product: "crash_instant", provider: "Kestrel Games", pace: 3 },
  { game_id: "CI-002", game_name: "Diamond Mines", product: "crash_instant", provider: "Blue Crane Studios", pace: 15 },
  { game_id: "CI-003", game_name: "Ball Drop", product: "crash_instant", provider: "Blue Crane Studios", pace: 12 },
  { game_id: "VS-001", game_name: "Virtual Football League", product: "virtual_sports", provider: "Kestrel Games", pace: 1 },
  { game_id: "VS-002", game_name: "Virtual Horses", product: "virtual_sports", provider: "Kestrel Games", pace: 1 },
] as const satisfies readonly SampleGame[];

export type GameId = (typeof GAMES)[number]["game_id"];

export function gameOf(id: GameId): SampleGame {
  return GAMES.find((g) => g.game_id === id)!;
}

/** The slots a casual player picks from. The fast instant games are left to the planted players. */
export const CASUAL_SLOTS: readonly GameId[] = ["SL-001", "SL-002", "SL-003", "SL-004", "SL-005"];
export const LIVE_AND_TABLES: readonly GameId[] = ["LC-001", "LC-002", "LC-003", "TG-001", "TG-002", "CI-001"];
