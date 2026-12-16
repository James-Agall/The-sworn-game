// clanFounding.ts: a player starts a clan of their own.
import { TileType } from "@colony/shared/protocol";
import type { Player, TownCenter } from "./types.js";
import { GAME_DAY_TICKS, TOWN_CENTER_MIN_SPACING_TILES } from "./constants.js";
import { type Clan, clans, makeClan, state, tileOwner } from "./state.js";
import { setTile } from "./chunks.js";
import { setTileClan, withClan } from "./clans.js";
import { initialStock } from "./economy.js";
import { isInReservedGrounds } from "./worldgen.js";
import { spawnStartingPeople, townCenterMaxHp } from "./colonists.js";
import { townCenterSpotOk } from "./construction.js";
import { refreshGoalSnapshot } from "./goals.js";
import { START_VISION_OFFSETS, broadcastTileUpdate, revealAround } from "./net.js";

// A Town Center spot for a new clan: open plains-like ground (5x5 clear of buildings, resources and water),
// a legal Town Center spot, outside the Abbey / Castle Ruin grounds and fort tiles, at least a quarter of the
// map side (and the Town Center spacing) from every Town Center, inside the map margin. Random sampling, the first fit wins; null when none is found.
export function findClanSite(): { x: number; y: number } | null {
  const size = state.WORLD_TILES_X;
  const minD = Math.max(TOWN_CENTER_MIN_SPACING_TILES, Math.floor(size / 4));
  const margin = 6;
  for (let tries = 0; tries < 4000; tries++) {
    const x = margin + Math.floor(Math.random() * (size - 2 * margin));
    const y = margin + Math.floor(Math.random() * (state.WORLD_TILES_Y - 2 * margin));
    if (state.townCenters.some((tc) => Math.hypot(tc.x - x, tc.y - y) < minD)) continue;
    if (isInReservedGrounds(x, y)) continue;
    let clear = true;
    for (let dy = -2; dy <= 2 && clear; dy++) {
      for (let dx = -2; dx <= 2 && clear; dx++) {
        const i = (y + dy) * size + (x + dx);
        if (state.tiles[i] !== TileType.Empty || tileOwner.has(i)) clear = false;
      }
    }
    if (!clear || !townCenterSpotOk(x, y)) continue;
    return { x, y };
  }
  return null;
}

// The player founds a new clan: its own stock (the starting stock), goals from scratch, a Town Center with
// its starting builder on a free spot (findClanSite). Returns the clan, or null (no room: stays in its clan).
export function foundClan(player: Player): Clan | null {
  const spot = findClanSite();
  if (!spot) return null;
  const id = clans.length;
  const clan = makeClan(id, `Clan ${id}`, player.color, Math.floor(state.cycleTick / GAME_DAY_TICKS));
  Object.assign(clan.stock, initialStock());
  clans.push(clan);
  player.clan = id;
  withClan(clan, () => {
    setTileClan(spot.y * state.WORLD_TILES_X + spot.x, id);
    setTile(spot.y * state.WORLD_TILES_X + spot.x, TileType.TownCenter);
    const tc: TownCenter = { x: spot.x, y: spot.y, level: 1, hp: townCenterMaxHp(1), clan: id };
    state.townCenters.push(tc);
    broadcastTileUpdate(spot.x, spot.y, TileType.TownCenter);
    revealAround(spot.x, spot.y, START_VISION_OFFSETS);
    spawnStartingPeople(tc);
    refreshGoalSnapshot();
  });
  state.heroRosterVersion++;
  return clan;
}
