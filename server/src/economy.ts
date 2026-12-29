// economy.ts: Stock, gathering, tree growth, synergies, crafting recipes, farms and farm stages, markets.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { armyPerk } from "./perkHooks.js";
import { TICK_RATE, TILE_SIZE, TileType, type ColonistKind, FarmStage } from "@colony/shared/protocol";
import { winterNow } from "./today.js";
import type { Colonist, FarmPlotState, Mob, ResourceKey, TileCoord } from "./types.js";
import {
  ARMY_SYNERGY_PER_NEIGHBOUR, BARN_FIELD_SHARES_BY_LEVEL, BARN_FULLTIME_FARMERS, BARN_FARM_RADIUS_TILES, CHOP_TICKS, FIELDS_PER_FARMER, HEMP_GROW_TICKS, HEMP_YIELD_PER_HARVEST, CRAFT_TICKS, EXCHANGE_RATES,
  FARMHAND_CYCLE_TICKS, FOOD_FARM_TILES, FOOD_TIME_MULT, FARM_FALLOW_TICKS, FARM_GROW_TICKS, FARM_HARVESTED_SHOW_TICKS, FARM_HARVESTS_BEFORE_FALLOW,
  FARM_HARVEST_TICKS, FARM_SOWN_FRACTION, FARM_SPROUTING_FRACTION, FARM_YIELD_PER_HARVEST, GOLD_SHOP_PRICES,
  HEMP_GROWING_FROM, HEMP_RIPE_FROM, INDUSTRIAL_SYNERGY_PER_BUILDING, INDUSTRIAL_SYNERGY_RADIUS, INDUSTRIAL_TILES,
  LUMBERJACK_TREE_RADIUS, LUMBERJACK_TREES_GUARANTEED, LUMBERJACK_WOOD_PER_TRIP, NEIGHBOURS_8, ORCHARD_BLOSSOM_UNTIL, ORCHARD_FRUITING_FROM,
  PASTURE_FAT_FROM, POST_TILE_TYPES, SHEEP_READY_FROM, SHEEP_WOOLLY_FROM, STARTING_FRUIT, STARTING_GRAIN, STARTING_IRON, STARTING_MEAT,
  STARTING_ROCK, STARTING_WOOD,
} from "./constants.js";
import { colonists, farmPlots, mobs, players, reservedResourceTiles, state, treeChops, wildlife } from "./state.js";
import { isWalkableTile } from "./pathfinding.js";
import { TREE_CHOP_DECAY_TICKS, treeAt } from "@colony/shared/trees";
import { byColumn, setTile, tileIndicesOf } from "./chunks.js";
import {
  biomeProductionFactor, getBuildingLevel, inBounds, levelBonus, placedFootprint, resourceKey, tileIndex, tileOccupiedByEntity,
  tileOfPixel,
} from "./tiles.js";
import { isInReservedGrounds } from "./worldgen.js";
import { countTilesOfType, isMilitaryTile, productionSpeedMultiplier, townCenterBonus } from "./colonists.js";
import { broadcastTileUpdate } from "./net.js";
import { clanById, clanIdAt } from "./clans.js";

import { plowGrowthMult, plowYieldMult } from "./agri.js";

export function initialStock(): Record<ResourceKey, number> {
  return {
    wood: STARTING_WOOD,
    iron: STARTING_IRON,
    rock: STARTING_ROCK,
    grain: STARTING_GRAIN,
    meat: STARTING_MEAT,
    fruit: STARTING_FRUIT,
    wool: 0,
    cotton: 0,
    clothes: 0,
    tools: 0,
    luxuryItems: 0,
    gold: 0,
    alcohol: 0,
  };
}

// Clan 0's starting stock (state.stock forwards to the active clan, see state.ts ClanFields).
state.stock = initialStock();

export function releaseResourceReservation(c: Colonist) {
  // A builder leaving its site (night shelter, death, desertion) frees its slot there; the site stays.
  c.buildSiteKey = null;
  c.repairKey = null;
  if (c.targetWildlifeId !== null) {
    const animal = wildlife.get(c.targetWildlifeId);
    if (animal && animal.reservedBy === c.id) animal.reservedBy = null;
    c.targetWildlifeId = null;
  }
  if (c.targetResourceX < 0 || c.targetResourceY < 0) return;
  const key = resourceKey(c.targetResourceX, c.targetResourceY);
  if (reservedResourceTiles.get(key) === c.id) {
    reservedResourceTiles.delete(key);
  }
}

export function isAdjacentToPlayerOrPost(tx: number, ty: number): boolean {
  for (const p of players.values()) {
    const t = tileOfPixel(p.x, p.y);
    if (Math.abs(t.x - tx) + Math.abs(t.y - ty) <= 1) return true;
  }
  const neighbors = [
    { x: tx + 1, y: ty },
    { x: tx - 1, y: ty },
    { x: tx, y: ty + 1 },
    { x: tx, y: ty - 1 },
  ];
  for (const n of neighbors) {
    if (!inBounds(n.x, n.y)) continue;
    if (POST_TILE_TYPES.includes(state.tiles[tileIndex(n.x, n.y)] as TileType)) return true;
  }
  return false;
}

// A uniformly random open tile (Empty, nobody on it, not next to a player / post, off reserved grounds). Random tiles
// first (on a mostly open map one of a few hundred hits); only then the exact count-and-pick over the whole map. The
// old version listed every open tile as an object each time: a ~0.6 s spike every 8 s on a 2048 map.
export function tryGrowTree() {
  if (countTilesOfType(TileType.Tree) >= state.MAX_TREES) return;
  // Battle engine phase 2: the occupied tiles once (tileOccupiedByEntity per tile was O(tiles x colonists), a
  // 600 ms spike with 1000 soldiers on the map); same tiles, same result.
  const occupied = new Set<number>();
  for (const p of players.values()) occupied.add(tileIndex(Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)));
  for (const c of colonists.values()) occupied.add(tileIndex(Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE)));
  const W = state.WORLD_TILES_X;
  const H = state.WORLD_TILES_Y;
  const open = (tx: number, ty: number) =>
    state.tiles[tileIndex(tx, ty)] === TileType.Empty &&
    !occupied.has(tileIndex(tx, ty)) &&
    !isAdjacentToPlayerOrPost(tx, ty) &&
    !isInReservedGrounds(tx, ty);
  let spot: TileCoord | null = null;
  for (let i = 0; i < 256 && !spot; i++) {
    const tx = Math.floor(Math.random() * W);
    const ty = Math.floor(Math.random() * H);
    if (open(tx, ty)) spot = { x: tx, y: ty };
  }
  if (!spot) {
    let n = 0;
    for (let tx = 0; tx < W; tx++) for (let ty = 0; ty < H; ty++) if (open(tx, ty)) n++;
    if (n === 0) return;
    let k = Math.floor(Math.random() * n);
    for (let tx = 0; tx < W && !spot; tx++) {
      for (let ty = 0; ty < H; ty++) {
        if (open(tx, ty) && k-- === 0) {
          spot = { x: tx, y: ty };
          break;
        }
      }
    }
  }
  if (!spot) return;
  setTile(tileIndex(spot.x, spot.y), TileType.Tree);
  broadcastTileUpdate(spot.x, spot.y, TileType.Tree);
}

export function tryGrowTreesNearLumberjackPosts() {
  const W = state.WORLD_TILES_X;
  const posts: TileCoord[] = byColumn(tileIndicesOf(TileType.LumberjackPost)).map((i) => ({ x: i % W, y: Math.floor(i / W) }));
  for (const post of posts) {
    // 2026-11-29: the world tree cap (MAX_TREES) no longer starves a Lumberjack Post. Forest regions put far more
    // trees on a big map than the cap (a 1024 world: ~116k vs 32k), so no post ever regrew a tree. A post with fewer
    // than LUMBERJACK_TREES_GUARANTEED trees around it always grows; above that the world cap applies as before.
    let around = 0;
    const candidates: TileCoord[] = [];
    for (let dx = -LUMBERJACK_TREE_RADIUS; dx <= LUMBERJACK_TREE_RADIUS; dx++) {
      for (let dy = -LUMBERJACK_TREE_RADIUS; dy <= LUMBERJACK_TREE_RADIUS; dy++) {
        const tx = post.x + dx;
        const ty = post.y + dy;
        if (!inBounds(tx, ty)) continue;
        if (state.tiles[tileIndex(tx, ty)] === TileType.Tree) around++;
        if (state.tiles[tileIndex(tx, ty)] !== TileType.Empty) continue;
        if (tileOccupiedByEntity(tx, ty)) continue;
        if (isAdjacentToPlayerOrPost(tx, ty)) continue;
        if (isInReservedGrounds(tx, ty)) continue;
        candidates.push({ x: tx, y: ty });
      }
    }
    if (candidates.length === 0) continue;
    if (around >= LUMBERJACK_TREES_GUARANTEED && countTilesOfType(TileType.Tree) >= state.MAX_TREES) continue;
    const spot = candidates[Math.floor(Math.random() * candidates.length)];
    setTile(tileIndex(spot.x, spot.y), TileType.Tree);
    broadcastTileUpdate(spot.x, spot.y, TileType.Tree);
  }
}

// Felling (2026-11-19): chops so far on the tree at (tx, ty); progress left untouched for TREE_CHOP_DECAY_TICKS
// (or on a tile that is no longer a tree) is dropped.
export function treeChopsDone(tx: number, ty: number): number {
  const i = tileIndex(tx, ty);
  const e = treeChops.get(i);
  if (!e) return 0;
  if (state.tiles[i] !== TileType.Tree || state.cycleTick - e[1] > TREE_CHOP_DECAY_TICKS) {
    treeChops.delete(i);
    return 0;
  }
  return e[0];
}

// One chop at a tree (a hero swing or a lumberjack strike). Only the chop that fells it pays out, so two
// choppers on one tree share the work and the wood is paid once. Returns the wood paid (0 = not felled yet).
export function chopTree(tx: number, ty: number): { wood: number; chops: number; need: number } {
  const i = tileIndex(tx, ty);
  const tree = treeAt(tx, ty);
  if (state.tiles[i] !== TileType.Tree) return { wood: 0, chops: 0, need: tree.chops };
  const chops = treeChopsDone(tx, ty) + 1;
  if (chops < tree.chops) {
    treeChops.set(i, [chops, state.cycleTick]);
    return { wood: 0, chops, need: tree.chops };
  }
  treeChops.delete(i);
  setTile(i, TileType.Empty);
  broadcastTileUpdate(tx, ty, TileType.Empty);
  return { wood: tree.wood, chops, need: tree.chops };
}

export function depositGatheredResource(kind: ColonistKind) {
  if (kind === "lumberjack") state.stock.wood += LUMBERJACK_WOOD_PER_TRIP;
  else if (kind === "ironMiner") state.stock.iron += 1;
  else if (kind === "rockMiner") state.stock.rock += 1;
}

export function industrialSynergyMultiplier(tx: number, ty: number): number {
  if (!INDUSTRIAL_TILES.includes(state.tiles[tileIndex(tx, ty)] as TileType)) return 1;
  let others = 0;
  for (let y = ty - INDUSTRIAL_SYNERGY_RADIUS; y <= ty + INDUSTRIAL_SYNERGY_RADIUS; y++) {
    for (let x = tx - INDUSTRIAL_SYNERGY_RADIUS; x <= tx + INDUSTRIAL_SYNERGY_RADIUS; x++) {
      if ((x === tx && y === ty) || !inBounds(x, y)) continue;
      if (INDUSTRIAL_TILES.includes(state.tiles[tileIndex(x, y)] as TileType)) others++;
    }
  }
  return 1 + others * INDUSTRIAL_SYNERGY_PER_BUILDING;
}

export function armyDamageMultiplier(tx: number, ty: number): number {
  let bonus = 0;
  for (const [dx, dy] of NEIGHBOURS_8) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!inBounds(nx, ny)) continue;
    const t = state.tiles[tileIndex(nx, ny)] as TileType;
    if (isMilitaryTile(t) || t === TileType.Blacksmith) bonus += ARMY_SYNERGY_PER_NEIGHBOUR;
  }
  return (1 + bonus + townCenterBonus()) * armyPerk(clanIdAt(tx, ty));
}

export function effectiveChopTicks(tx: number, ty: number): number {
  const level = getBuildingLevel(tx, ty);
  return Math.max(
    1,
    Math.round((CHOP_TICKS * (1 - levelBonus(level)) * biomeProductionFactor(tx, ty)) /
        (productionSpeedMultiplier() * industrialSynergyMultiplier(tx, ty)))
  );
}

// Same multipliers as effectiveChopTicks, on the farmhand's multi-day cycle.
export function effectiveFarmhandCycleTicks(tx: number, ty: number): number {
  const level = getBuildingLevel(tx, ty);
  return Math.max(
    1,
    // Food balance (2026-11-06): food farms x FOOD_TIME_MULT.
    Math.round((FARMHAND_CYCLE_TICKS * (FOOD_FARM_TILES.has(state.tiles[tileIndex(tx, ty)] as TileType) ? FOOD_TIME_MULT : 1) *
        (1 - levelBonus(level)) * biomeProductionFactor(tx, ty)) /
        (productionSpeedMultiplier() * industrialSynergyMultiplier(tx, ty)))
  );
}

export function effectiveCraftTicks(tx: number, ty: number): number {
  const level = getBuildingLevel(tx, ty);
  return Math.max(1, Math.round((CRAFT_TICKS * (1 - levelBonus(level))) / (productionSpeedMultiplier() * industrialSynergyMultiplier(tx, ty))));
}

// Set after a load (or a new field) so the next tick assigns fields before anything grows.
let farmFieldsDirty = true;
export function markFarmFieldsDirty() {
  farmFieldsDirty = true;
}

export function isBarnStaffed(bx: number, by: number): boolean {
  return barnFarmerCount(bx, by) > 0;
}

export function barnFarmerCount(bx: number, by: number): number {
  let n = 0;
  for (const c of colonists.values()) if (c.kind === "farmer" && c.postX === bx && c.postY === by) n++;
  return n;
}

// Full-time farmers a Barn employs (BARN_FULLTIME_FARMERS, any level).
export function barnFarmerCap(_bx: number, _by: number): number {
  return BARN_FULLTIME_FARMERS;
}

// Old fields a staffed Barn keeps growing: its level's BARN_FIELD_SHARES_BY_LEVEL x FIELDS_PER_FARMER (0 unstaffed).
export function barnFieldRoom(bx: number, by: number): number {
  if (barnFarmerCount(bx, by) === 0) return 0;
  const level = Math.min(Math.max(getBuildingLevel(bx, by), 1), BARN_FIELD_SHARES_BY_LEVEL.length);
  return BARN_FIELD_SHARES_BY_LEVEL[level - 1] * FIELDS_PER_FARMER;
}

export function farmPlotCountForBarn(bx: number, by: number): number {
  let n = 0;
  for (const plot of farmPlots.values()) if (plot.barnX === bx && plot.barnY === by) n++;
  return n;
}

// Farm labour (2026-11-06): every field goes to the nearest staffed Barn of its clan within BARN_FARM_RADIUS_TILES
// (Chebyshev) that still has room (farmers x FIELDS_PER_FARMER fields); fields are served nearest first (ties by
// key), so the same fields keep their Barn from one pass to the next. A field left over gets barnX -1 and does not grow.
export function assignFieldsToBarns() {
  const barns: { x: number; y: number; clan: number; room: number }[] = [];
  for (const i of tileIndicesOf(TileType.BarnPost)) {
    const x = i % state.WORLD_TILES_X;
    const y = Math.floor(i / state.WORLD_TILES_X);
    const room = barnFieldRoom(x, y);
    if (room > 0) barns.push({ x, y, clan: clanIdAt(x, y), room });
  }
  // Nearest fields first (to any staffed Barn), ties by key, so a full Barn keeps its closest fields.
  const near = new Map<string, number>();
  for (const key of farmPlots.keys()) {
    const [px, py] = key.split(",").map(Number);
    let d = Infinity;
    for (const b of barns) d = Math.min(d, Math.hypot(b.x - px, b.y - py));
    near.set(key, d);
  }
  const keys = Array.from(farmPlots.keys()).sort((a, b) => near.get(a)! - near.get(b)! || (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys) {
    const plot = farmPlots.get(key)!;
    const [px, py] = key.split(",").map(Number);
    // A field that is gone (raided, overbuilt) drops its record.
    const t = inBounds(px, py) ? state.tiles[tileIndex(px, py)] : -1;
    if (t !== (plot.crop === "hemp" ? TileType.CottonFarm : TileType.FarmPlot)) {
      farmPlots.delete(key);
      continue;
    }
    const clan = clanIdAt(px, py);
    let best: (typeof barns)[number] | null = null;
    let bestD = Infinity;
    for (const b of barns) {
      if (b.room <= 0 || b.clan !== clan) continue;
      if (Math.max(Math.abs(b.x - px), Math.abs(b.y - py)) > BARN_FARM_RADIUS_TILES) continue;
      const d = Math.hypot(b.x - px, b.y - py);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (best) best.room--;
    plot.barnX = best ? best.x : -1;
    plot.barnY = best ? best.y : -1;
  }
}

// Siege and starving (QUEUE-2026-12-19 Q2.2): a town loses only the food it can no longer reach. Once a second the
// tiles raiders hold are worked out: each raider holds the tiles it can walk to in RAIDER_HOLD_STEPS steps, so a wall or
// a shut gate still shields what lies behind it. A field a raider holds, or that its Barn's people cannot walk to
// without crossing a held tile (raiders at the gate, round the Barn, across the only road), is cut off: it stands
// still (neither grows nor is harvested) until the way is clear. The fields the Barn still reaches, the farms raiders
// do not hold and the stores keep feeding the town; a field that is destroyed is gone (assignFieldsToBarns).
export const RAIDER_HOLD_STEPS = 2;
// How far round a Barn its people's walk to the fields is followed (past its field radius, for a way round).
const CUT_OFF_SEARCH_MARGIN = 6;
const raiderHeld = new Set<number>();
const cutOffFields = new Set<string>();
export const isFieldCutOff = (tx: number, ty: number) => cutOffFields.has(resourceKey(tx, ty));
// A raid's mob (a nightly raid's group, or one that marched in one), not a visitor, a garrison or a camp's guard.
export const isRaider = (m: Mob) => !m.visitor && m.hp > 0 && (m.groupId !== null || m.regimentId != null || m.raidClan !== undefined);
// True while a raider holds any tile of the building anchored at (tx, ty).
export function heldByRaiders(tx: number, ty: number): boolean {
  if (raiderHeld.size === 0) return false;
  const fp = placedFootprint(tx, ty);
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) if (raiderHeld.has(tileIndex(tx + dx, ty + dy))) return true;
  return false;
}

function markRaiderHeld() {
  raiderHeld.clear();
  const prev = state.hostileMover;
  state.hostileMover = true;
  try {
    for (const m of mobs.values()) {
      if (!isRaider(m)) continue;
      const at = tileOfPixel(m.x, m.y);
      if (!inBounds(at.x, at.y)) continue;
      raiderHeld.add(tileIndex(at.x, at.y));
      let ring = [at];
      for (let step = 0; step < RAIDER_HOLD_STEPS && ring.length > 0; step++) {
        const next: TileCoord[] = [];
        for (const t of ring) {
          for (const [dx, dy] of NEIGHBOURS_8) {
            const x = t.x + dx, y = t.y + dy;
            if (!isWalkableTile(x, y) || raiderHeld.has(tileIndex(x, y))) continue;
            raiderHeld.add(tileIndex(x, y));
            next.push({ x, y });
          }
        }
        ring = next;
      }
    }
  } finally {
    state.hostileMover = prev;
  }
}

// The tiles the Barn at (bx, by)'s people reach without crossing a held tile, or null when no raider holds anything
// near it (every field it tends is reached).
function barnReach(bx: number, by: number): Set<number> | null {
  const r = BARN_FARM_RADIUS_TILES + CUT_OFF_SEARCH_MARGIN;
  const fp = placedFootprint(bx, by);
  const x0 = bx - r, x1 = bx + fp.w - 1 + r, y0 = by - r, y1 = by + fp.h - 1 + r;
  let near = false;
  for (const i of raiderHeld) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { near = true; break; }
  }
  if (!near) return null;
  const seen = new Set<number>();
  const queue: TileCoord[] = [];
  const visit = (x: number, y: number) => {
    if (x < x0 || x > x1 || y < y0 || y > y1 || !isWalkableTile(x, y)) return;
    const i = tileIndex(x, y);
    if (seen.has(i) || raiderHeld.has(i)) return;
    seen.add(i);
    queue.push({ x, y });
  };
  // From the ring round the Barn's footprint.
  for (let x = bx - 1; x <= bx + fp.w; x++) { visit(x, by - 1); visit(x, by + fp.h); }
  for (let y = by; y < by + fp.h; y++) { visit(bx - 1, y); visit(bx + fp.w, y); }
  for (let q = 0; q < queue.length; q++) {
    const t = queue[q];
    visit(t.x + 1, t.y); visit(t.x - 1, t.y); visit(t.x, t.y + 1); visit(t.x, t.y - 1);
  }
  return seen;
}

function markCutOffFields() {
  markRaiderHeld();
  cutOffFields.clear();
  if (raiderHeld.size === 0) return;
  const reach = new Map<string, Set<number> | null>();
  for (const [key, plot] of farmPlots) {
    if (plot.barnX < 0) continue;
    const [px, py] = key.split(",").map(Number);
    if (raiderHeld.has(tileIndex(px, py))) {
      cutOffFields.add(key);
      continue;
    }
    const barnKey = resourceKey(plot.barnX, plot.barnY);
    let seen = reach.get(barnKey);
    if (seen === undefined) {
      seen = barnReach(plot.barnX, plot.barnY);
      reach.set(barnKey, seen);
    }
    if (!seen) continue;
    const reached = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inBounds(px + dx, py + dy) && seen.has(tileIndex(px + dx, py + dy)));
    if (!reached) cutOffFields.add(key);
  }
}

// Why the field at (tx, ty) is not tended ("" = a Barn tends it): no Barn of its clan within range, or every Barn in
// range is unstaffed / already tending all the fields its farmers can.
export function fieldStatus(tx: number, ty: number): string {
  const plot = farmPlots.get(resourceKey(tx, ty));
  if (!plot) return "";
  if (plot.barnX >= 0) return cutOffFields.has(resourceKey(tx, ty)) ? "Cut off: raiders hold it or the way from its Barn" : "";
  const clan = clanIdAt(tx, ty);
  for (let y = ty - BARN_FARM_RADIUS_TILES; y <= ty + BARN_FARM_RADIUS_TILES; y++) {
    for (let x = tx - BARN_FARM_RADIUS_TILES; x <= tx + BARN_FARM_RADIUS_TILES; x++) {
      if (inBounds(x, y) && state.tiles[tileIndex(x, y)] === TileType.BarnPost && clanIdAt(x, y) === clan) {
        return "Not tended: the Barns in range have no farmer free (each farmer keeps " + FIELDS_PER_FARMER + " fields)";
      }
    }
  }
  return "No barn in range";
}

export function farmPlotIndices(state: FarmPlotState["state"]): number[] {
  const result: number[] = [];
  for (const [plotKey, plot] of farmPlots) {
    if (plot.state !== state) continue;
    const [plotX, plotY] = plotKey.split(",").map(Number);
    result.push(tileIndex(plotX, plotY));
  }
  return result;
}

// Grow / harvest phase length for a plot, scaled by its Barn's level and synergy, its own biome and
// colony happiness (fallow is never scaled).
// Agriculture extras: the Barn's clan's iron plow speeds every phase but fallow (x IRON_PLOW_GROWTH_MULT).
export function effectiveFarmPlotTicks(base: number, plotX: number, plotY: number, plot: FarmPlotState): number {
  const bonus = levelBonus(getBuildingLevel(plot.barnX, plot.barnY));
  const plow = plot.barnX >= 0 ? plowGrowthMult(clanIdAt(plot.barnX, plot.barnY)) : 1;
  return Math.max(
    1,
    Math.round(
      (base * (1 - bonus) * biomeProductionFactor(plotX, plotY)) /
        (productionSpeedMultiplier() * industrialSynergyMultiplier(plot.barnX, plot.barnY) * plow)
    )
  );
}

export function sowFarmPlot(plot: FarmPlotState, ticks: number) {
  plot.state = "sown";
  plot.growTicksRemaining = ticks;
  plot.growTicksTotal = ticks;
}

export function newFarmPlot(crop?: "hemp"): FarmPlotState {
  const plot: FarmPlotState = {
    barnX: -1,
    barnY: -1,
    ...(crop ? { crop } : {}),
    growTicksRemaining: 0,
    growTicksTotal: 0,
    harvestTicksRemaining: 0,
    harvestsSinceFallow: 0,
    fallowTicksRemaining: 0,
    harvestedTicksRemaining: 0,
    state: "sown",
  };
  // The first sowing is the flat grow time (as before: the plot's multipliers apply from the second cycle on).
  sowFarmPlot(plot, cropGrowTicks(plot));
  return plot;
}

// Grain: FARM_GROW_TICKS (food balance included); hemp: HEMP_GROW_TICKS.
function cropGrowTicks(plot: FarmPlotState): number {
  return plot.crop === "hemp" ? HEMP_GROW_TICKS : FARM_GROW_TICKS;
}

export function updateFarmPlots() {
  // Farm labour: fields are (re)assigned to Barns once a second (and on the first tick after a load).
  if (state.cycleTick % TICK_RATE === 0 || farmFieldsDirty) {
    farmFieldsDirty = false;
    assignFieldsToBarns();
    markCutOffFields();
  }
  for (const [plotKey, plot] of farmPlots) {
    // A resting field recovers on its own; only re-sowing it needs the farmer.
    if (plot.state === "fallow" && plot.fallowTicksRemaining > 0) plot.fallowTicksRemaining--;
    if (plot.harvestedTicksRemaining > 0) plot.harvestedTicksRemaining--;
    // No Barn tends it (none in range, or all full): it does not grow.
    if (plot.barnX < 0 || state.tiles[tileIndex(plot.barnX, plot.barnY)] !== TileType.BarnPost) continue;
    // Siege: cut off from its Barn, it waits.
    if (cutOffFields.has(plotKey)) continue;
    const [plotX, plotY] = plotKey.split(",").map(Number);
    if (plot.state === "fallow") {
      if (plot.fallowTicksRemaining <= 0) sowFarmPlot(plot, effectiveFarmPlotTicks(cropGrowTicks(plot), plotX, plotY, plot));
    } else if (plot.state === "harvesting") {
      plot.harvestTicksRemaining--;
      if (plot.harvestTicksRemaining <= 0) {
        plot.harvestedTicksRemaining = FARM_HARVESTED_SHOW_TICKS;
        // Clans: the barn's clan gets the crop. Hemp never lies fallow.
        if (plot.crop === "hemp") {
          clanById(clanIdAt(plot.barnX, plot.barnY)).stock.cotton += HEMP_YIELD_PER_HARVEST;
          sowFarmPlot(plot, effectiveFarmPlotTicks(cropGrowTicks(plot), plotX, plotY, plot));
          continue;
        }
        const clanId = clanIdAt(plot.barnX, plot.barnY);
        clanById(clanId).stock.grain += Math.round(FARM_YIELD_PER_HARVEST * plowYieldMult(clanId));
        plot.harvestsSinceFallow++;
        if (plot.harvestsSinceFallow >= FARM_HARVESTS_BEFORE_FALLOW) {
          plot.harvestsSinceFallow = 0;
          plot.state = "fallow";
          plot.fallowTicksRemaining = FARM_FALLOW_TICKS;
        } else {
          sowFarmPlot(plot, effectiveFarmPlotTicks(cropGrowTicks(plot), plotX, plotY, plot));
        }
      }
    } else {
      // Stardew phase 5b: old fields do not grow in winter.
      if (winterNow()) continue;
      plot.growTicksRemaining--;
      if (plot.state === "sown" && plot.growTicksRemaining <= plot.growTicksTotal * (1 - FARM_SOWN_FRACTION)) {
        plot.state = "growing";
      }
      if (plot.growTicksRemaining <= 0) {
        plot.state = "harvesting";
        plot.harvestTicksRemaining = effectiveFarmPlotTicks(FARM_HARVEST_TICKS, plotX, plotY, plot);
      }
    }
  }
}

// 0..1 through the plot's current grow phase (1 while ripe/fallow).
export function farmPlotProgress(plot: FarmPlotState): number {
  if (plot.state === "harvesting" || plot.state === "fallow") return 1;
  return plot.growTicksTotal > 0 ? 1 - plot.growTicksRemaining / plot.growTicksTotal : 0;
}

export function farmPlotStage(plot: FarmPlotState): FarmStage {
  if (plot.state === "harvesting") return FarmStage.Ripe;
  // Hemp has only the Sown / Growing / Ripe art.
  if (plot.crop === "hemp") {
    const h = farmPlotProgress(plot);
    return h < HEMP_GROWING_FROM ? FarmStage.Sown : h < HEMP_RIPE_FROM ? FarmStage.Growing : FarmStage.Ripe;
  }
  if (plot.state === "fallow") return FarmStage.Fallow;
  if (plot.harvestedTicksRemaining > 0) return FarmStage.Harvested;
  const p = farmPlotProgress(plot);
  if (p < FARM_SOWN_FRACTION) return FarmStage.Sown;
  return p < FARM_SPROUTING_FRACTION ? FarmStage.Sprouting : FarmStage.Growing;
}

// 0..1 through a farmhand's current produce cycle (the batch lands at 1).
export function farmhandProgress(c: Colonist): number {
  return c.cycleTicksTotal > 0 ? Math.min(1, Math.max(0, 1 - c.chopTicksRemaining / c.cycleTicksTotal)) : 0;
}

export function farmhandFarmStage(tile: TileType, p: number): FarmStage | null {
  if (tile === TileType.CottonFarm) return p < HEMP_GROWING_FROM ? FarmStage.Sown : p < HEMP_RIPE_FROM ? FarmStage.Growing : FarmStage.Ripe;
  if (tile === TileType.Pasture || tile === TileType.PigPasture) return p < PASTURE_FAT_FROM ? FarmStage.Growing : FarmStage.Fat;
  if (tile === TileType.WoolFarm) return p < SHEEP_WOOLLY_FROM ? FarmStage.Sheared : p < SHEEP_READY_FROM ? FarmStage.Woolly : FarmStage.Ripe;
  if (tile === TileType.Orchard) {
    return p < ORCHARD_BLOSSOM_UNTIL ? FarmStage.Blossoming : p < ORCHARD_FRUITING_FROM ? FarmStage.Growing : FarmStage.Fruiting;
  }
  return null;
}

// Flattened [tile index, FarmStage] for every grain plot and every staffed animal/orchard/hemp farm.
export function farmStagesForSnapshot(): number[] {
  const out: number[] = [];
  for (const [plotKey, plot] of farmPlots) {
    const [plotX, plotY] = plotKey.split(",").map(Number);
    out.push(tileIndex(plotX, plotY), farmPlotStage(plot));
  }
  const seen = new Set<number>();
  for (const c of colonists.values()) {
    if (c.kind !== "farmhand") continue;
    const index = tileIndex(c.postX, c.postY);
    if (seen.has(index)) continue;
    const stage = farmhandFarmStage(state.tiles[index] as TileType, farmhandProgress(c));
    if (stage === null) continue;
    seen.add(index);
    out.push(index, stage);
  }
  return out;
}

export function handleExchangeResource(from: "wood" | "iron" | "rock", to: "wood" | "iron" | "rock") {
  if (!state.marketBuilt || from === to) return;
  const rate = EXCHANGE_RATES[from]?.[to];
  if (!rate) return;
  if (state.stock[from] < rate.give) return;
  state.stock[from] -= rate.give;
  state.stock[to] += rate.get;
}

export function handleBuyWithGold(item: "tools" | "clothes" | "luxuryItems" | "wood" | "iron" | "rock") {
  if (!state.goldShopBuilt) return;
  const price = GOLD_SHOP_PRICES[item];
  if (!price) return;
  if (state.stock.gold < price.cost) return;
  state.stock.gold -= price.cost;
  (state.stock as Record<string, number>)[item] += price.amount;
}
