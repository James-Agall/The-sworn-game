// tavernTip.ts: points a new village at the nearest town's tavern, where fighters can be hired on the first day. It is
// the first line of the Progression panel's "next" list until the early raids are over or someone is hired, and is
// called out once, with the place marked on the map, on the first morning.
import { TICK_RATE, TileType } from "@colony/shared/protocol";
import { tileIndicesOf } from "./chunks.js";
import { clanTownCenters, forEachClan } from "./clans.js";
import { EARLY_RAID_NIGHTS, GAME_DAY_TICKS } from "./constants.js";
import { broadcastEvent, circleOffsets, revealAround } from "./net.js";
import { recruitsOf } from "./recruit/loyalty.js";
import { compassDirection, type CompassDir } from "@colony/shared/raidWarning";
import { foundingDay, ownerSiteIds, sites, state } from "./state.js";
import { ownerAt } from "./tiles.js";

const COMPASS_WORD: Record<CompassDir, string> = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
// How often a village that has not been told is looked at: its first minute, hours before the first raid gathers.
const TAVERN_TIP_TICKS = 45 * TICK_RATE;

export function nearestTownTavern(): { x: number; y: number; tiles: number; town: string; dir: string } | null {
  const tc = clanTownCenters()[0];
  if (!tc) return null;
  let best: { x: number; y: number; tiles: number; town: string; dir: string } | null = null;
  for (const i of tileIndicesOf(TileType.Tavern)) {
    const site = sites.get(ownerSiteIds[ownerAt(i) - 1] ?? "");
    if (!site || site.faction !== "human" || site.cleared || site.captured || site.provoked) continue;
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X), tiles = Math.round(Math.hypot(x - tc.x, y - tc.y));
    if (!best || tiles < best.tiles) best = { x, y, tiles, town: site.name, dir: COMPASS_WORD[compassDirection(x - tc.x, y - tc.y)] };
  }
  return best;
}

// The active clan's line, or "" once it no longer helps.
export function tavernTip(): string {
  const day = Math.floor(state.cycleTick / GAME_DAY_TICKS) - foundingDay();
  if (state.creative || day < 0 || day > EARLY_RAID_NIGHTS || recruitsOf(state.clan.id).length > 0) return "";
  const t = nearestTownTavern();
  return t ? `Fighters for hire: the tavern in ${t.town}, ${t.tiles} tiles to the ${t.dir}. They come armed and need no camp` : "";
}

export function updateTavernTip() {
  if (state.cycleTick === 0 || state.cycleTick % TAVERN_TIP_TICKS !== 0) return;
  forEachClan(() => {
    if (state.progress.tavernTold) return;
    const text = tavernTip(), t = text ? nearestTownTavern() : null;
    if (!t) return;
    state.progress.tavernTold = true;
    revealAround(t.x, t.y, circleOffsets(4));
    broadcastEvent("milestone", text);
  });
}
