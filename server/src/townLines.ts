// Q4.9: which troop line a town raises (shared troopLines.ts). The land within LAND_TILES of its keep decides (keeps
// themselves always stand on levelled plains): some marsh makes marsh wardens, mostly hills hill clans; of the others every
// second town (by its number) breeds riders, the rest keep a town guard. Nothing is stored: a town always has the same line.
import { Biome } from "@colony/shared/protocol";
import { TROOP_LINES, type TroopLineId } from "@colony/shared/troopLines";
import type { Colonist, SiteState } from "./types.js";
import { state } from "./state.js";
import { inBounds, tileIndex } from "./tiles.js";

const LAND_TILES = 32, LAND_STEP = 4, MARSH_SHARE = 0.06, HILL_SHARE = 0.55;
export function lineOfTown(s: Pick<SiteState, "keepX" | "keepY" | "num">): TroopLineId {
  let all = 0, hills = 0, marsh = 0;
  for (let y = s.keepY - LAND_TILES; y <= s.keepY + LAND_TILES; y += LAND_STEP) {
    for (let x = s.keepX - LAND_TILES; x <= s.keepX + LAND_TILES; x += LAND_STEP) {
      if (!inBounds(x, y)) continue;
      const b = state.biomes[tileIndex(x, y)];
      all++;
      if (b === Biome.Hills) hills++;
      else if (b === Biome.Swamp) marsh++;
    }
  }
  return marsh >= all * MARSH_SHARE && marsh ? "marsh" : hills >= all * HILL_SHARE && hills ? "hill" : s.num % 2 ? "guild" : "riders";
}
// A fresh soldier joins a line: its health (damage and speed: units.ts unitStats).
export function joinLine(c: Colonist, line: TroopLineId | undefined) {
  if (!line) return;
  c.line = line;
  c.maxHp = Math.round(c.maxHp * TROOP_LINES[line].hp);
  c.hp = c.maxHp;
}
