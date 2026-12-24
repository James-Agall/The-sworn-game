// Q4b.1 the world map (shared campaign.ts): the campaign regions of the world and the snapshot the client draws: the lie of
// the land in MAP_CELL_TILES cells, the regions, the clan's own towns, the towns and camps it has sighted, and the hero's host.
// The land is read from the biomes and tiles once per world (generated, loaded or restarted), so old saves have it too.
import { roadsNow } from "./today.js";
import { Biome, TICK_RATE, TILE_SIZE, TileType, isWaterTile } from "@colony/shared/protocol";
import { LAND_CODE, LANDS, MAP_CELL_TILES, regionGrid, regionIndexAt, regionNames, landOfCode, type CampaignRegion, type Land, type MapPlace, type WorldMapSnapshot } from "@colony/shared/campaign";
import type { Player } from "./types.js";
import { CAMP_LOOKOUT_BAND_TILES } from "./constants.js";
import { clans, colonists, sites, state } from "./state.js";
import { townCentersOfClan } from "./clans.js";
import { tierOf } from "./diplomacy.js";
import { isSoldierKind } from "./unitKinds.js";
import { journeys, roadPosition, supplyCaravans } from "./onRoad.js";
import { warbandName, warbandSize, warbandTile, warbands } from "./warbands.js";

const STEP = 4;
// A sighted band is on the map within this of the host or a town of the clan.
const BAND_SHOWN_TILES = 90;
let cache: { biomes: unknown; salt: number; regions: CampaignRegion[]; land: string; lands?: Land[]; cellColumns: number } | undefined;

function build(): NonNullable<typeof cache> {
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, cellColumns = Math.ceil(W / MAP_CELL_TILES), cellRows = Math.ceil(H / MAP_CELL_TILES);
  const { columns, rows } = regionGrid(W, H);
  const tally = Array.from({ length: columns * rows }, () => ({}) as Partial<Record<Land, number>>);
  let land = "";
  for (let cy = 0; cy < cellRows; cy++) {
    for (let cx = 0; cx < cellColumns; cx++) {
      const n: Record<Land, number> = { plains: 0, forest: 0, hills: 0, marsh: 0, lake: 0, sea: 0 };
      let all = 0;
      for (let y = cy * MAP_CELL_TILES + 2; y < Math.min(H, (cy + 1) * MAP_CELL_TILES); y += STEP) {
        for (let x = cx * MAP_CELL_TILES + 2; x < Math.min(W, (cx + 1) * MAP_CELL_TILES); x += STEP) {
          const i = y * W + x, t = state.tiles[i], b = state.biomes[i];
          all++;
          if (t === TileType.SeaWater) n.sea++;
          else if (isWaterTile(t)) n.lake++;
          else if (b === Biome.Hills) n.hills++;
          else if (b === Biome.Swamp) n.marsh++;
          else if (t === TileType.Tree) n.forest++;
          else n.plains++;
        }
      }
      // Woods are never a solid mass of trees, and a lake or marsh shows before it fills half the cell.
      const kind: Land = n.sea * 2 > all ? "sea" : n.lake * 3 > all ? "lake" : n.marsh * 3 > all ? "marsh" : n.hills * 2 > all ? "hills" : n.forest * 6 > all ? "forest" : "plains";
      land += LAND_CODE[kind];
      const r = tally[regionIndexAt(W, H, cx * MAP_CELL_TILES + MAP_CELL_TILES / 2, cy * MAP_CELL_TILES + MAP_CELL_TILES / 2)];
      r[kind] = (r[kind] ?? 0) + 1;
    }
  }
  // What a region is: its commonest land; the plain ones only where nothing else makes up a third of it.
  const lands = tally.map((r) => {
    const all = LANDS.reduce((s, l) => s + (r[l] ?? 0), 0);
    const best = LANDS.filter((l) => l !== "plains").sort((a, b) => (r[b] ?? 0) - (r[a] ?? 0))[0];
    return (r[best] ?? 0) * 3 >= all && all ? best : "plains";
  });
  const names = regionNames(lands, state.worldNoiseSalt);
  const regions = lands.map((l, id): CampaignRegion => {
    const col = id % columns, row = Math.floor(id / columns);
    return {
      id, col, row, land: l, name: names[id],
      x0: Math.ceil((col * W) / columns), y0: Math.ceil((row * H) / rows), x1: Math.ceil(((col + 1) * W) / columns) - 1, y1: Math.ceil(((row + 1) * H) / rows) - 1,
    };
  });
  return { biomes: state.biomes, salt: state.worldNoiseSalt, regions, land, cellColumns };
}
const world = () => (cache && cache.biomes === state.biomes && cache.salt === state.worldNoiseSalt ? cache : (cache = build()));
// What each drawing cell is, row by row.
export const landCells = () => { const w = world(); return { land: (w.lands ??= [...w.land].map(landOfCode)), columns: w.cellColumns }; };
export const campaignRegions = (): CampaignRegion[] => world().regions;
export const regionAt = (tx: number, ty: number): CampaignRegion => world().regions[regionIndexAt(state.WORLD_TILES_X, state.WORLD_TILES_Y, tx, ty)];

export function worldMapSnapshot(player: Player): WorldMapSnapshot {
  const w = world(), clan = player.clan ?? 0;
  const places: MapPlace[] = townCentersOfClan(clan).map((tc, i) => ({ id: tc.id, kind: "home", name: tc.name ?? `Settlement ${i + 1}`, x: tc.x, y: tc.y }));
  for (const s of sites.values()) {
    if (!s.sighted || s.cleared || s.captured) continue;
    places.push(s.faction === "human"
      ? { id: s.id, kind: "town", name: s.name, x: s.keepX, y: s.keepY, tier: tierOf(clan, s) }
      : { id: s.id, kind: "camp", name: s.name, x: s.keepX, y: s.keepY, faction: s.faction });
  }
  // Q4b.9 temporary camps.
  const camps = (clans.find((c) => c.id === clan)?.progress.hostCamps ?? []).filter((c) => c.up);
  for (const c of camps) places.push({ id: c.id, kind: "hostcamp", name: c.name, x: c.x, y: c.y, worn: Math.round(c.worn * 100) });
  // Q4b.3 bands on the march: those seen, while they are near the host or a town of the clan.
  const eyes = [{ x: player.x / TILE_SIZE, y: player.y / TILE_SIZE }, ...townCentersOfClan(clan)];
  for (const b of warbands.values()) {
    const at = warbandTile(b);
    if (b.sighted && (eyes.some((e) => Math.hypot(e.x - at.x, e.y - at.y) <= BAND_SHOWN_TILES) || camps.some((c) => c.parts.lookout && c.worn < 0.5 && Math.hypot(c.x - at.x, c.y - at.y) <= CAMP_LOOKOUT_BAND_TILES))) places.push({ id: b.id, kind: "band", name: warbandName(b), x: at.x, y: at.y, faction: b.fromSite ? "human" : b.faction, count: warbandSize(b) });
  }
  // Q4b.7 the clan's supply caravans.
  for (const v of supplyCaravans.values()) if (v.clan === clan) {
    const at = roadPosition(v, state.cycleTick);
    places.push({ id: v.id, kind: "caravan", name: `Supply caravan from ${v.from}`, x: Math.floor(at.x), y: Math.floor(at.y), seconds: Math.max(0, Math.ceil((v.start + v.path[v.path.length - 1].t - state.cycleTick) / TICK_RATE)), risk: Math.round(v.risk * 100) });
  }
  // On the road they are off the map (onRoad.ts).
  let soldiers = journeys.get(player.profileKey)?.units.filter((c) => c.hp > 0).length ?? 0;
  for (const c of colonists.values()) if (c.hp > 0 && (c.follow === player.profileKey || c.marchWith === player.profileKey) && (isSoldierKind(c.kind) || c.kind === "hero")) soldiers++;
  const x = Math.floor(player.x / TILE_SIZE), y = Math.floor(player.y / TILE_SIZE);
  return {
    width: state.WORLD_TILES_X, height: state.WORLD_TILES_Y, ...regionGrid(state.WORLD_TILES_X, state.WORLD_TILES_Y), roads: roadsNow(), cellColumns: w.cellColumns, land: w.land, regions: w.regions, places,
    host: { x, y, region: regionIndexAt(state.WORLD_TILES_X, state.WORLD_TILES_Y, x, y), soldiers, ...(player.battleAt !== undefined && state.cycleTick - player.battleAt < 5 * TICK_RATE ? { battle: true } : {}) },
  };
}
