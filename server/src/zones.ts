import { clockMs } from "./repeatable.js";
import { addItem, itemCount, takeItem } from "./items.js";
import { calendarNow, calendarDayNow, cropGrowthMult, rainingNow } from "./today.js";
import { sendEvent,handleSetTile,someoneStandsOn } from "./construction.js";
// zones.ts: Modular building phase 3 (2026-11-09, shared/src/zones.ts): painted zones per clan, growing-zone crops,
// loose goods (piles) and the zone jobs (till / sow / tend / harvest / haul) free villagers and idle Barn farmers do.
//
// Zones are a layer beside the tiles (no setTile / chunk versions / diff log): zone records with their tile sets,
// crop state per growing tile and piles per tile, all saved (optional fields: old saves have none). A harvest leaves
// a pile of loose goods on its tile; a hauler carries it to the nearest stockpile zone whose filters take it (else to
// the nearest own Barn for food / cloth, else a Town Center) and it enters the clan's stock there (a stockpile keeps a
// tally of what it received). Phase 4 (work.ts): free villagers take zone jobs by their farming / hauling priorities
// (ZONE_PRIORITY_WORK_RATE), and every Barn farmer with no old field to tend works zones (ZONE_FARMER_WORK_RATE).
import { DAYS_PER_YEAR } from "@colony/shared/calendar";
import { ORCHARD_YIELD_BY_AGE } from "@colony/shared/agri";

import { getBuildingLevel } from "./tiles.js";
const orchardTrees = new Map<number,{planted:number,last:number,frostLoss?:boolean}>();
const ORCHARD_RANGE_PER_LEVEL = 6, ORCHARD_BATCH = 4;
import {streetLine} from "@colony/shared/streetLine";
import {makeWatchRoute} from './watchRoute.js';
import { RARE_SEED, gardenGrade } from "@colony/shared/cooking";
import { QUALITY_GRADES } from "@colony/shared/progression";
import { TileType,isGateTile } from "@colony/shared/protocol";
import { THIN_CROP,
  CROP_ITEM, CROP_RESOURCE, CROP_SOWN_FRACTION, CROPS, CropStage, isRareCrop, PILE_RESOURCES, RESOURCE_CATEGORY, STOCK_CATEGORIES, ZONE_EDIT_MAX_TILES,
  STOCKPILE_CAPACITY_PER_TILE, STOCKPILE_POT_BONUS_MAX, STOCKPILE_POT_BONUS_PER_POT, STOCKPILE_STOREROOM_CAPACITY_MULT, stockWeight,
  ZONE_EDIT_RANGE_TILES, ZONE_KIND_LABEL, ZONE_KINDS, rleDecode, rleEncode, type CropId, type StockCategory, type ZoneKind,
  type ZonesSnapshot, ROTATION_CROPS, ROTATION_YIELD
} from "@colony/shared/zones";
import type { Colonist, Player, TileCoord } from "./types.js";
import { players, constructionSites, clans, colonists, sites, state } from "./state.js";
import {
  COLONIST_SPEED, ZONE_CROP_GROW_TICKS, ZONE_CROP_YIELD, ZONE_HARVEST_TICKS, ZONE_HAUL_CARRY, ZONE_HAUL_TICKS, ZONE_JOB_RANGE_TILES,
  ZONE_JOB_RETRY_TICKS, ZONE_JOB_ROUTE_CANDIDATES, ZONE_SOW_TICKS, ZONE_TEND_TICKS, ZONE_TILL_TICKS, ZONE_UNTENDED_GROWTH,
} from "./constants.js";
import { TICK_RATE } from "@colony/shared/protocol";
import { inBounds, ownerAt, tileIndex, tileOfPixel } from "./tiles.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { clanById, clanIdAt, isForeignClanTile, townCentersOfClan, withClan } from "./clans.js";
import { FERTILISER_GROWTH_BONUS, HAY_PER_WHEAT_HARVEST } from "@colony/shared/animals";
import { gatesOpen, } from "./progression.js";
import { setTile, tileIndicesOf } from "./chunks.js";
import { broadcastTileUpdate } from "./net.js";
import { isInOvergrownLandmark } from "./overgrownLandmarks.js";
import { roomAtIndex } from "./structures.js";

import { ensurePaddocks, paddockGrassForSave, paddockSnapshot, restorePaddocks } from "./paddocks.js";
import { plowGrowthMult, plowYieldMult, setOrchardTreesNear } from "./agri.js";

export interface ZoneRec {
  homePaused?: boolean;
  patrol?:import('@colony/shared/watch').WatchRoute;
  id: number;
  siteNum?:number;
  ruralKey?:string;
  worldAnchor?:number;
  clan: number;
  kind: ZoneKind;
  name: string;
  crop?: CropId;
  // Q7.8: every other sowing is another crop.
  rotate?: boolean;
  filters?: StockCategory[];
  tiles: Set<number>;
  // Stockpiles: goods delivered here (a tally; the stock spends them like any other).
  stored: Partial<Record<string, number>>;
}
interface CropRec {
  stage: number;
  progress: number;
  // Tended by a villager or watered by the hero: full growth speed (else ZONE_UNTENDED_GROWTH).
  tended: boolean;
  // Stardew phase 5a: a hero plot (tilled by the hero outside every zone): the owning clan, and the crop sown on it.
  // A plot inside a zone (painted over it later) grows its own crop until harvested, then follows the zone.
  plot?: number;
  crop?: CropId;
  // Gap closure G6: manured (x (1 + FERTILISER_GROWTH_BONUS) growth) until harvested.
  fert?: boolean;
  // Q7.8: the crop last harvested here (another one now yields ROTATION_YIELD more).
  last?: CropId;
  // Q7b.7: how the hero sowed it by hand (yield multiplier: under 1 a thin patch, over 1 an even stand) until harvested.
  stand?: number;
}
interface Pile {
  res: string;
  n: number;
  clan: number;
}
type JobKind = "pick" | "till" | "sow" | "tend" | "harvest" | "haul";
interface ZoneJob {
  kind: JobKind;
  tile: number;
  phase: "go" | "work" | "carry";
  work: number;
  // Haul: where to (a tile index; a Barn / Town Center is approached from beside it) and what is carried.
  dest?: number;
  zoneId?: number;
  carry?: { res: string; n: number };
}

const zones = new Map<number, ZoneRec>();
const zoneOfTile = new Map<number, number>();
const crops = new Map<number, CropRec>();
const piles = new Map<number, Pile>();
let nextZoneId = 1;
// Bumped by every change the clients draw (zones, crop stages, piles).
let version = 1;
// Per player: the version last sent and when (wall clock: the game may be paused while zones are painted).
const sent = new WeakMap<Player, { v: number; at: number }>();
const ZONES_RESEND_MS = 500;
const townZoneSight=new WeakMap<Player,string>();
// Jobs and reservations are not saved: a load restarts every job (zonesForSave puts carried goods back down first).
const jobs = new Map<string, ZoneJob>();
const reserved = new Map<number, string>();
const retry = new Map<string, number>();

const W = () => state.WORLD_TILES_X;
const bump = () => {
  version++;
};
// Animal paddocks (paddocks.ts): the Animal area zones, and the snapshot version (paddock changes resend it).
export const watchZoneById=(id:number,clan:number)=>{const z=zones.get(id);return z?.kind==='watch'&&z.clan===clan?z:undefined;};
export const watchZones=(clan:number)=>Array.from(zones.values()).filter(z=>z.kind==='watch'&&z.clan===clan);
export function animalZones(): ZoneRec[] {
  return Array.from(zones.values()).filter((z) => z.kind === "animal");
}
// Holding court (court.ts): a clan's zones of one kind, each with its name and a tile in it (the lowest index).
export function clanZoneSpots(clan: number, kind: ZoneKind): { name: string; x: number; y: number }[] {
  const out: { name: string; x: number; y: number }[] = [];
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== kind || !z.tiles.size || z.siteNum !== undefined || z.ruralKey !== undefined) continue;
    let i = Infinity;
    for (const t of z.tiles) if (t < i) i = t;
    out.push({ name: z.name, x: i % W(), y: Math.floor(i / W()) });
  }
  return out;
}
// Festivals (festivals.ts): a zone covers this tile (no props on fields, pens or stockpiles).
export function tileInZone(i: number): boolean {
  return zoneOfTile.has(i);
}
export function zonesVersion(): number {
  return version;
}
export function bumpZones() {
  bump();
}

// NPC animal zones stay separate from every player's clan and use the existing paddock records.
export function createTownAnimalZone(siteNum:number,name:string,list:number[]){
 const z=createZone(-siteNum,'animal');z.siteNum=siteNum;z.name=name;
 for(const i of list)if(!zoneOfTile.has(i)&&state.tiles[i]===TileType.Empty){z.tiles.add(i);zoneOfTile.set(i,z.id);}
 bump();return z;
}
export function createRuralAnimalZone(key:string,name:string,list:number[]){
 const z=createZone(-100000-zones.size,'animal');z.ruralKey=key;z.worldAnchor=list[0];z.name=name;
 for(const i of list)if(!zoneOfTile.has(i)&&state.tiles[i]===TileType.Empty){z.tiles.add(i);zoneOfTile.set(i,z.id);}bump();return z;
}
// ---- painting ----
function tileOk(kind: ZoneKind, i: number, clan: number): boolean {
  const x = i % W();
  const y = Math.floor(i / W());
  if (!inBounds(x, y) || ownerAt(i) !== 0 || isForeignClanTile(x, y, clan)) return false;
  // Growing: natural open ground only. Others: anything walkable.
  if (kind === "growing" || kind === "orchard") return state.tiles[i] === TileType.Empty;
  return state.tiles[i] === TileType.Empty || isWalkableTile(x, y);
}

// F21: what a farm zone clears away under it. Trees and rock stay: they are worth cutting.
const UNDERGROWTH = new Set<number>([TileType.BerryBush, TileType.BerryBushPicked, TileType.MushroomPatch, TileType.MushroomPatchPicked, TileType.Overgrowth]);
function clearField(z: ZoneRec, list: number[]) {
  let stands = 0;
  for (const i of list) {
    const x = i % W(), y = Math.floor(i / W()), t = state.tiles[i];
    if (zoneOfTile.has(i) || t === TileType.Empty || ownerAt(i) !== 0 || isForeignClanTile(x, y, z.clan)) continue;
    if (!UNDERGROWTH.has(t) || isInOvergrownLandmark(x, y)) { stands++; continue; }
    setTile(i, TileType.Empty);
    broadcastTileUpdate(x, y, TileType.Empty);
  }
  return stands;
}

function inEditRange(player: Player, x: number, y: number): boolean {
  const r = ZONE_EDIT_RANGE_TILES;
  const p = tileOfPixel(player.x, player.y);
  if (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= r) return true;
  return townCentersOfClan(player.clan).some((tc) => Math.max(Math.abs(tc.x - x), Math.abs(tc.y - y)) <= r);
}

function removeTile(i: number) {
  const id = zoneOfTile.get(i);
  if (id === undefined) return;
  zoneOfTile.delete(i); orchardTrees.delete(i);
  // A hero plot outlives the zone painted over it.
  if (crops.get(i)?.plot === undefined) crops.delete(i);
  const z = zones.get(id);
  if (z) {
    z.tiles.delete(i);
    if (z.tiles.size === 0) zones.delete(id);
  }
}

function defaultName(kind: ZoneKind, crop?: CropId): string {
  let n = 1;
  for (const z of zones.values()) if (z.kind === kind) n++;
  return `${kind === "growing" && crop === "hemp" ? "Hemp field" : kind === "growing" && crop === "hops" ? "Hop field" : kind === "growing" && crop && crop !== "wheat" ? `${crop[0].toUpperCase()}${crop.slice(1)} field` : kind === "growing" ? "Wheat field" : ZONE_KIND_LABEL[kind]} ${n}`;
}

export function createZone(clan: number, kind: ZoneKind, crop?: CropId): ZoneRec {
  const z: ZoneRec = {
    id: nextZoneId++, clan, kind, name: defaultName(kind, crop), tiles: new Set(), stored: {},
    ...(kind === "growing" ? { crop: crop ?? "wheat" } : {}),
    ...(kind === "stockpile" ? { filters: [...STOCK_CATEGORIES] } : {}),
  };
  zones.set(z.id, z);
  return z;
}

export function addZoneTiles(z: ZoneRec, list: number[]): number {
  let added = 0;
  for (const i of list) {
    if (zoneOfTile.has(i) || !tileOk(z.kind, i, z.clan)) continue;
    zoneOfTile.set(i, z.id);
    z.tiles.add(i);
    if(z.kind==="orchard" && (i%W()+Math.floor(i/W()))%2===0) orchardTrees.set(i,{planted:calendarDayNow(),last:-1});
    added++;
  }
  if(z.kind==='watch')z.patrol=makeWatchRoute(z.tiles);
  bump();
  return added;
}

export function handleZoneEdit(player: Player, m: Record<string, unknown>) {
  if (player.dead) return;
  const clan = player.clan ?? 0;
  const zoneId = typeof m.zoneId === "number" ? m.zoneId : undefined;
  const own = zoneId !== undefined ? zones.get(zoneId) : undefined;
  if (own && own.clan !== clan) return;
  const flat = Array.isArray(m.tiles) ? m.tiles : [];
  const list: number[] = [];
  for (let k = 0; k + 1 < flat.length && list.length < ZONE_EDIT_MAX_TILES; k += 2) {
    const x = flat[k];
    const y = flat[k + 1];
    if (!Number.isInteger(x) || !Number.isInteger(y) || !inBounds(x, y) || !inEditRange(player, x, y)) continue;
    list.push(tileIndex(x, y));
  }
  if ((m.op === "paint" || m.op === "erase") && flat.length >= 2 && list.length < Math.min(flat.length >> 1, ZONE_EDIT_MAX_TILES)) {
    sendEvent(player, "build", `${list.length ? "Part of the zone is" : "Too far: zones are"} beyond ${ZONE_EDIT_RANGE_TILES} tiles of your hero or a Town Center`);
  }
  const changedZoneIds=new Set(list.map(i=>zoneOfTile.get(i)));
  switch (m.op) {
    case "paint": {
      let z = own;
      if (!z) {
        const kind = m.kind as ZoneKind;
        if (!ZONE_KINDS.includes(kind)) return;
        const crop = CROPS.includes(m.crop as CropId) && !isRareCrop(m.crop as CropId) ? (m.crop as CropId) : undefined;
        z = createZone(clan, kind, crop);
      }
      const stands = z.kind === "growing" || z.kind === "orchard" ? clearField(z, list) : 0;
      addZoneTiles(z, list);
      if (stands) sendEvent(player, "build", `${stands} tile${stands === 1 ? "" : "s"} of the field ${stands === 1 ? "is" : "are"} taken by trees, rock or buildings: clear them and paint there again`);
      if(z.kind==="home" && process.env.SWORN_HOME_LOTS!=="0" && list.some(i=>homeExposed(i)))sendEvent(player,"build","Some home lots are outside a protective wall. Residents may still build there.");
      if (z.tiles.size === 0) zones.delete(z.id);
      break;
    }
    case "erase":
      for (const i of list) {
        const id = zoneOfTile.get(i);
        if (id !== undefined && zones.get(id)?.clan === clan && (zoneId === undefined || id === zoneId)) removeTile(i);
      }
      break;
    case "rename":
      if (own && typeof m.name === "string") own.name = m.name.trim().slice(0, 32) || own.name;
      break;
    case "setCrop":
      // A new crop: the sown / growing tiles go back to tilled (ripe ones are harvested first by nobody: lost).
      if (own?.kind === "growing" && CROPS.includes(m.crop as CropId) && !isRareCrop(m.crop as CropId) && own.crop !== m.crop) {
        own.crop = m.crop as CropId;
        for (const i of own.tiles) {
          const c = crops.get(i);
          if (c && c.stage > CropStage.Tilled) Object.assign(c, { stage: CropStage.Tilled, progress: 0, tended: false, crop: undefined, stand: undefined });
        }
      }
      break;
    case "setRotate":
      if (own?.kind === "growing") own.rotate = m.rotate === true || undefined;
      break;
    case 'pauseHousing':
      if(own?.kind==='home' && typeof m.homePaused==='boolean') own.homePaused=m.homePaused;
      break;
    case "setFilters":
      if (own?.kind === "stockpile" && Array.isArray(m.filters)) own.filters = STOCK_CATEGORIES.filter((c) => (m.filters as unknown[]).includes(c));
      break;
    case "delete":
      if (own) for (const i of Array.from(own.tiles)) removeTile(i);
      if (own) zones.delete(own.id);
      break;
    default:
      return;
  }
  if(m.op==='erase')for(const z of zones.values())if(z.kind==='watch'&&changedZoneIds.has(z.id))z.patrol=makeWatchRoute(z.tiles);
  bump();
}

// ---- crops (once a second) ----
export function updateZones() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const raining = rainingNow();
  for (const [i, c] of crops) {
    if (state.tiles[i] !== TileType.Empty || (!zoneOfTile.has(i) && c.plot === undefined)) {
      // Built over (or the zone went): the crop is gone.
      crops.delete(i);
      bump();
      continue;
    }
    if (c.stage !== CropStage.Sown && c.stage !== CropStage.Growing) continue;
    const z = zones.get(zoneOfTile.get(i) ?? -1);
    const cropId = c.crop ?? z?.crop ?? "wheat";
    const grow = ZONE_CROP_GROW_TICKS[cropId];
    // Stardew phase 5b: rain waters every unroofed crop for the day; the season (or a roof: greenhouse) sets the speed.
    const roofed = roomAtIndex(i) !== null;
    if (!roofed && !c.tended && raining) {
      c.tended = true;
      bump();
    }
    const season = cropGrowthMult(cropId, roofed);
    if (season <= 0) continue;
    // Agriculture extras: the clan's iron plow (a zone tile's clan, or a hero plot's).
    const plow = plowGrowthMult(z?.clan ?? c.plot ?? 0);
    c.progress += TICK_RATE * season * plow * (c.tended ? 1 : ZONE_UNTENDED_GROWTH) * (c.fert ? 1 + FERTILISER_GROWTH_BONUS : 1);
    const stage = c.progress >= grow ? CropStage.Ripe : c.progress >= grow * CROP_SOWN_FRACTION ? CropStage.Growing : CropStage.Sown;
    if (stage !== c.stage) {
      c.stage = stage;
      bump();
    }
  }
  reconcileTallies();
  // Animal paddocks: fence lines may have changed.
  ensurePaddocks();
  // Workers that are gone (died, left the clan): their reservations go.
  for (const [id, job] of jobs) {
    if (colonists.has(id)) continue;
    jobs.delete(id);
    if (reserved.get(job.tile) === id) reserved.delete(job.tile);
  }
}

// Stardew phase 5b (calendar.ts): every dawn the crops need water again (rain or the hero / villagers).
export function resetCropWatering() {
  let n = 0;
  for (const c of crops.values()) if (c.tended) (c.tended = false), n++;
  if (n > 0) bump();
}
// The first day of winter: sown / growing crops outside a roofed room die back to tilled soil (a hero plot loses its
// crop; ripe crops wait to be harvested). Returns how many died.
export function frostCrops(): number {
  // A quarter of exposed trees lose half their next harvest. The trunk survives.
  for (const [i,t] of orchardTrees) if(roomAtIndex(i)===null && Math.random()<0.25) t.frostLoss=true;
  let n = 0;
  for (const [i, c] of crops) {
    if ((c.stage !== CropStage.Sown && c.stage !== CropStage.Growing) || roomAtIndex(i) !== null) continue;
    Object.assign(c, { stage: CropStage.Tilled, progress: 0, tended: false, crop: undefined, stand: undefined });
    n++;
  }
  if (n > 0) bump();
  return n;
}

// ---- piles ----
// One good per tile: another good already there goes to the nearest tile (within 2) that is free or holds the same;
// with none, straight into the clan's stock.
function addPile(i: number, res: string, n: number, clan: number) {
  bump();
  const x0 = i % W();
  const y0 = Math.floor(i / W());
  for (let r = 0; r <= 2; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !inBounds(x0 + dx, y0 + dy)) continue;
        const j = tileIndex(x0 + dx, y0 + dy);
        const p = piles.get(j);
        if (p && p.res !== res) continue;
        if (p) p.n += n;
        else piles.set(j, { res, n, clan });
        return;
      }
    }
  }
  const stock = clanById(clan).stock as Record<string, number>;
  stock[res] = (stock[res] ?? 0) + n;
}

// ---- gap closure G2: capacity, overflow, tallies ----
export function zoneCapacity(z: ZoneRec): number {
  if (z.kind !== "stockpile") return 0;
  let cap = 0;
  for (const i of z.tiles) cap += STOCKPILE_CAPACITY_PER_TILE * (roomAtIndex(i)?.stats.role === "storeroom" ? STOCKPILE_STOREROOM_CAPACITY_MULT : 1);
  // Clay pit and pottery: the clan's clay pots (any grade) hold more.
  const pots = (clanById(z.clan).progress.items.clayPot ?? []).reduce((a, b) => a + b, 0);
  return cap * (1 + Math.min(STOCKPILE_POT_BONUS_MAX, pots * STOCKPILE_POT_BONUS_PER_POT));
}
export function zoneUsed(z: ZoneRec): number {
  let w = 0;
  for (const [k, v] of Object.entries(z.stored)) w += (v ?? 0) * stockWeight(k);
  return w;
}
// Weight on its way to zone `id` (loads being carried there).
function zoneIncoming(id: number): number {
  let w = 0;
  for (const j of jobs.values()) if (j.zoneId === id && j.carry) w += j.carry.n * stockWeight(j.carry.res);
  return w;
}
// Units of `res` zone z can still take (stored and incoming loads counted).
function zoneRoomFor(z: ZoneRec, res: string): number {
  return Math.max(0, Math.floor((zoneCapacity(z) - zoneUsed(z) - zoneIncoming(z.id)) / stockWeight(res)));
}
// Per clan: last second's stock and the deliveries since (net outflow = last + delivered - now).
const lastStock = new Map<number, Record<string, number>>();
const deliveredSince = new Map<number, Record<string, number>>();
function reconcileTallies() {
  for (const clan of clans) {
    const stock = clan.stock as Record<string, number>;
    const last = lastStock.get(clan.id);
    const got = deliveredSince.get(clan.id) ?? {};
    const piles = Array.from(zones.values()).filter((z) => z.clan === clan.id && z.kind === "stockpile").sort((a, b) => a.id - b.id);
    for (const res of PILE_RESOURCES) {
      let take = last ? Math.max(0, (last[res] ?? 0) + (got[res] ?? 0) - (stock[res] ?? 0)) : 0;
      let total = 0;
      for (const z of piles) total += z.stored[res] ?? 0;
      take = Math.max(take, total - Math.max(0, stock[res] ?? 0));
      for (const z of piles) {
        if (take <= 0) break;
        const have = z.stored[res] ?? 0;
        if (have <= 0) continue;
        const n = Math.min(have, take);
        z.stored[res] = have - n;
        if (z.stored[res]! <= 1e-9) delete z.stored[res];
        take -= n;
        bump();
      }
    }
    lastStock.set(clan.id, { ...stock });
    deliveredSince.set(clan.id, {});
  }
}

function acceptsRes(z: ZoneRec, res: string): boolean {
  return z.kind === "stockpile" && (z.filters ?? []).includes(RESOURCE_CATEGORY[res] ?? "other");
}

// The nearest place a hauler takes `res` from tile `from`: a matching stockpile tile, else an own Barn (food / cloth),
// else an own Town Center. dest = tile index (walk onto it, or beside a building).
// Gap closure G2: a stockpile with no room left is skipped (the next matching one, else the hubs); `room` = units it
// can still take.
function haulDestination(res: string, clan: number, from: number): { dest: number; zoneId?: number; room?: number } | null {
  const fx = from % W();
  const fy = Math.floor(from / W());
  let best: { dest: number; zoneId?: number; room?: number; d: number } | null = null;
  for (const z of zones.values()) {
    if (z.clan !== clan || !acceptsRes(z, res)) continue;
    const room = zoneRoomFor(z, res);
    if (room < 1) continue;
    for (const i of z.tiles) {
      const d = Math.max(Math.abs((i % W()) - fx), Math.abs(Math.floor(i / W()) - fy));
      if (!best || d < best.d) best = { dest: i, zoneId: z.id, room, d };
    }
  }
  if (best) return best;
  const cat = RESOURCE_CATEGORY[res];
  const hubs: number[] = [];
  if (cat === "food" || cat === "cloth") for (const i of tileIndicesOf(TileType.BarnPost)) if (clanIdAt(i % W(), Math.floor(i / W())) === clan && ownerAt(i) === 0) hubs.push(i);
  if (hubs.length === 0) for (const tc of townCentersOfClan(clan)) hubs.push(tileIndex(tc.x, tc.y));
  for (const i of hubs) {
    const d = Math.max(Math.abs((i % W()) - fx), Math.abs(Math.floor(i / W()) - fy));
    if (!best || d < best.d) best = { dest: i, d };
  }
  return best;
}

function deliver(job: ZoneJob, clan: number) {
  const carry = job.carry!;
  const stock = clanById(clan).stock as Record<string, number>;
  stock[carry.res] = (stock[carry.res] ?? 0) + carry.n;
  const got = deliveredSince.get(clan) ?? {};
  got[carry.res] = (got[carry.res] ?? 0) + carry.n;
  deliveredSince.set(clan, got);
  const z = job.zoneId !== undefined ? zones.get(job.zoneId) : undefined;
  // Gap closure G2: what no longer fits is stock without a tally (left at the Town Center).
  job.carry = undefined;
  if (z) {
    const fit = Math.min(carry.n, Math.max(0, Math.floor((zoneCapacity(z) - zoneUsed(z) - zoneIncoming(z.id)) / stockWeight(carry.res))));
    if (fit > 0) z.stored[carry.res] = (z.stored[carry.res] ?? 0) + fit;
  }
  bump();
}

// ---- jobs ----
const near = (c: Colonist, i: number) => {
  const t = tileOfPixel(c.x, c.y);
  return Math.max(Math.abs(t.x - (i % W())), Math.abs(t.y - Math.floor(i / W()))) <= 1;
};
function pathTo(c: Colonist, i: number): TileCoord[] | null {
  const x = i % W();
  const y = Math.floor(i / W());
  const start = tileOfPixel(c.x, c.y);
  if (Math.max(Math.abs(start.x - x), Math.abs(start.y - y)) <= (isWalkableTile(x, y) ? 0 : 1)) return [];
  const goal = isWalkableTile(x, y) ? { x, y } : findAdjacentWalkable(x, y);
  return goal ? findPath(start, goal) : null;
}
function reservedByOther(i: number, id: string): boolean {
  const r = reserved.get(i);
  if (!r || r === id) return false;
  const job = jobs.get(r);
  if (job && job.tile === i && colonists.has(r)) return true;
  reserved.delete(i);
  return false;
}

function jobFor(i: number, z: ZoneRec): JobKind | null {
  if(z.kind==="orchard"){const t=orchardTrees.get(i),day=calendarDayNow();return t&&state.tiles[i]===TileType.Empty&&t.last!==day&&(state.seasonsOff||calendarNow().season===1+(Math.floor(i/W())%2))?"pick":null;}
  if (z.kind !== "growing" || state.tiles[i] !== TileType.Empty) return null;
  const c = crops.get(i);
  const stage = c?.stage ?? CropStage.Untilled;
  if (stage === CropStage.Ripe) return "harvest";
  if (stage === CropStage.Tilled) return "sow";
  if (stage === CropStage.Untilled) return "till";
  // Stardew phase 5b: no tending a crop that cannot grow now (out of season / winter, outdoors).
  if (!c!.tended && cropGrowthMult(c!.crop ?? z.crop ?? "wheat", roomAtIndex(i) !== null) > 0) return "tend";
  return null;
}
const JOB_ORDER: Record<JobKind, number> = { pick:0, harvest: 0, haul: 1, sow: 2, till: 3, tend: 4 };
const JOB_TICKS: Record<JobKind, number> = { pick:ZONE_HARVEST_TICKS, harvest: ZONE_HARVEST_TICKS, haul: ZONE_HAUL_TICKS, sow: ZONE_SOW_TICKS, till: ZONE_TILL_TICKS, tend: ZONE_TEND_TICKS };

// Phase 4: which zone jobs a worker takes (farm = till / sow / tend / harvest; haul = carry piles).
export interface ZoneWorkFilter {
  orchard?: boolean;
  farm: boolean;
  haul: boolean;
}
const ALL_ZONE_WORK: ZoneWorkFilter = { farm: true, haul: true };

function planJob(c: Colonist, filter: ZoneWorkFilter): ZoneJob | null {
  const clan = c.clan ?? 0;
  const t = tileOfPixel(c.x, c.y);
  const R = ZONE_JOB_RANGE_TILES;
  const cands: { kind: JobKind; tile: number; d: number }[] = [];
  const dist = (i: number) => Math.max(Math.abs((i % W()) - t.x), Math.abs(Math.floor(i / W()) - t.y));
  for (const z of zones.values()) {
    if(z.clan!==clan || (filter.orchard ? z.kind!=="orchard" : !filter.farm||z.kind!=="growing")) continue;
    for (const i of z.tiles) {
      const d = dist(i);
      if(filter.orchard ? Math.max(Math.abs(i%W()-c.postX),Math.abs(Math.floor(i/W())-c.postY))>ORCHARD_RANGE_PER_LEVEL*getBuildingLevel(c.postX,c.postY) : d>R) continue;
      const kind = jobFor(i, z);
      if (!kind || reservedByOther(i, c.id)) continue;
      cands.push({ kind, tile: i, d });
    }
  }
  for (const [i, p] of piles) {
    if (!filter.haul || p.clan !== clan || p.n < 1) continue;
    const d = dist(i);
    if (d > R || reservedByOther(i, c.id)) continue;
    cands.push({ kind: "haul", tile: i, d });
  }
  if (cands.length === 0) return null;
  cands.sort((a, b) => JOB_ORDER[a.kind] - JOB_ORDER[b.kind] || a.d - b.d || a.tile - b.tile);
  for (const cand of cands.slice(0, ZONE_JOB_ROUTE_CANDIDATES)) {
    const path = pathTo(c, cand.tile);
    if (!path) continue;
    c.path = path;
    reserved.set(cand.tile, c.id);
    return { kind: cand.kind, tile: cand.tile, phase: "go", work: JOB_TICKS[cand.kind] };
  }
  return null;
}

function endJob(c: Colonist, job: ZoneJob) {
  if (job.carry) {
    // Interrupted mid-carry: put the goods down where the worker stands.
    const t = tileOfPixel(c.x, c.y);
    addPile(tileIndex(t.x, t.y), job.carry.res, job.carry.n, c.clan ?? 0);
  }
  jobs.delete(c.id);
  if (reserved.get(job.tile) === c.id) reserved.delete(job.tile);
  c.path = [];
  c.state = "idle";
}

// Drops any zone job (night shelter, a new post): carried goods are put down.
export function cancelZoneJob(c: Colonist) {
  const job = jobs.get(c.id);
  if (job) endJob(c, job);
}

export function hasZoneJob(c: Colonist): boolean {
  return jobs.has(c.id);
}

// Phase 4: what a worker's zone job is (labels), or undefined.
export function zoneJobKind(c: Colonist): JobKind | undefined {
  return jobs.get(c.id)?.kind;
}

// Busy farm times (crafting plan step 1): planting and harvest jobs.
const RUSH_JOBS = new Set<JobKind>(["till", "sow", "harvest"]);

// Phase 4 (work.ts): the distance in tiles (Chebyshev) to the nearest free zone job of that sort within
// ZONE_JOB_RANGE_TILES of c, or null. No path check (the job itself plans the route). `rush`: till / sow / harvest only.
export function zoneJobDistance(c: Colonist, sort: "farm" | "haul", rush = false): number | null {
  const clan = c.clan ?? 0;
  const t = tileOfPixel(c.x, c.y);
  const R = ZONE_JOB_RANGE_TILES;
  const dist = (i: number) => Math.max(Math.abs((i % W()) - t.x), Math.abs(Math.floor(i / W()) - t.y));
  let best: number | null = null;
  if (sort === "haul") {
    for (const [i, p] of piles) {
      if (p.clan !== clan || p.n < 1) continue;
      const d = dist(i);
      if (d <= R && (best === null || d < best) && !reservedByOther(i, c.id)) best = d;
    }
    return best;
  }
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== "growing") continue;
    for (const i of z.tiles) {
      const d = dist(i);
      if (d > R || (best !== null && d >= best)) continue;
      const kind = jobFor(i, z);
      if (kind && (!rush || RUSH_JOBS.has(kind)) && !reservedByOther(i, c.id)) best = d;
    }
  }
  return best;
}

// Phase 4: does the clan have any free zone job of that sort (anywhere)? Used to decide whether a better-priority
// job is waiting (work.ts), so cheap: the first hit returns.
// F24 (ranks.ts): how many tiles of the clan's fields and garden plots are sown.
export function sownTiles(clan: number): number {
  let n = 0;
  for (const [i, c] of crops) if (c.stage >= CropStage.Sown && (c.plot ?? zones.get(zoneOfTile.get(i) ?? -1)?.clan) === clan) n++;
  return n;
}
export function clanHasZoneWork(clan: number, sort: "farm" | "haul"): boolean {
  if (sort === "haul") {
    for (const [i, p] of piles) if (p.clan === clan && p.n >= 1 && !reservedByOther(i, "")) return true;
    return false;
  }
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== "growing") continue;
    for (const i of z.tiles) if (jobFor(i, z) && !reservedByOther(i, "")) return true;
  }
  return false;
}

// Busy farm times (crafting plan step 1): does the clan have at least `min` open till / sow / harvest jobs?
export function clanHasCropRush(clan: number, min: number): boolean {
  let n = 0;
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== "growing") continue;
    for (const i of z.tiles) {
      const kind = jobFor(i, z);
      if (kind && RUSH_JOBS.has(kind) && !reservedByOther(i, "") && ++n >= min) return true;
    }
  }
  return false;
}

// A worker's zone step: true while it is busy with a zone job (callers skip their own idle behaviour).
export function updateZoneWorker(c: Colonist, dt: number, rate: number, filter: ZoneWorkFilter = ALL_ZONE_WORK): boolean {
  let job = jobs.get(c.id);
  if (!job) {
    if (!filter.orchard && !filter.farm && !filter.haul) return false;
    if (zones.size === 0 && piles.size === 0) return false;
    const wait = retry.get(c.id) ?? 0;
    if (wait > 0) {
      retry.set(c.id, wait - 1);
      return false;
    }
    job = planJob(c, filter) ?? undefined;
    if (!job) {
      retry.set(c.id, ZONE_JOB_RETRY_TICKS);
      return false;
    }
    jobs.set(c.id, job);
  }
  const clan = c.clan ?? 0;
  // Still worth doing?
  if (job.phase !== "carry") {
    const z = zones.get(zoneOfTile.get(job.tile) ?? -1);
    const valid = job.kind === "haul" ? (piles.get(job.tile)?.n ?? 0) >= 1 : !!z && z.clan === clan && jobFor(job.tile, z) === job.kind;
    if (!valid) {
      endJob(c, job);
      return true;
    }
  }
  if (job.phase === "go" || job.phase === "carry") {
    const target = job.phase === "go" ? job.tile : job.dest!;
    if (c.path.length > 0) {
      advanceAlongPath(c, dt, COLONIST_SPEED);
      c.state = job.phase === "carry" ? "carrying" : "returning";
      return true;
    }
    if (!near(c, target)) {
      // Interrupted (night, a blocked path): find the way again once, else give up.
      const path = pathTo(c, target);
      if (!path || path.length === 0) {
        endJob(c, job);
        return true;
      }
      c.path = path;
      return true;
    }
    if (job.phase === "carry") {
      deliver(job, clan);
      endJob(c, job);
      return true;
    }
    job.phase = "work";
  }
  // Working on the tile.
  c.state = job.kind === "haul" ? "idle" : "farming";
  job.work -= rate;
  if (job.work > 0) return true;
  const i = job.tile;
  const crop = crops.get(i);
  const z = zones.get(zoneOfTile.get(i) ?? -1);
  switch (job.kind) {
    case "pick": {const t=orchardTrees.get(i)!;t.last=calendarDayNow();const age=Math.max(0,Math.min(ORCHARD_YIELD_BY_AGE.length-1,Math.floor((t.last-t.planted)/DAYS_PER_YEAR)));addPile(i,"fruit",Math.max(1,Math.round(ORCHARD_BATCH*ORCHARD_YIELD_BY_AGE[age]*(t.frostLoss?0.5:1))),clan);delete t.frostLoss;break;}
    case "till":
      crops.set(i, { stage: CropStage.Tilled, progress: 0, tended: false });
      break;
    case "sow": {
      // (A hero plot inside the zone stays a plot; it now grows the zone's crop.)
      // Gap closure G6: with manure in the stores the sower fertilises the tile (one manure).
      const fert = crop?.fert || withClan(clanById(clan), () => itemCount("manure") > 0 && takeItem("manure", 1));
      if (crop) Object.assign(crop, { stage: CropStage.Sown, progress: 0, tended: false, crop: z && rotationCrop(z, i, crop.last), fert });
      else crops.set(i, { stage: CropStage.Sown, progress: 0, tended: false, fert });
      break;
    }
    case "tend":
      if (crop) crop.tended = true;
      break;
    case "harvest": {
      const cropId = crop?.crop ?? z?.crop ?? "wheat", rotated = rotationMult(crop, cropId) * (crop?.stand ?? 1);
      // Back to tilled soil: sow again.
      if (crop) Object.assign(crop, { stage: CropStage.Tilled, progress: 0, tended: false, crop: undefined, fert: false, last: cropId, stand: undefined });
      else crops.set(i, { stage: CropStage.Tilled, progress: 0, tended: false, last: cropId });
      harvestYield(i, cropId, clan, rotated);
      addHay(clan, cropId);
      break;
    }
    case "haul": {
      const p = piles.get(i);
      if (!p) break;
      const to = haulDestination(p.res, clan, i);
      // Gap closure G2: no more than the stockpile can still take.
      const n = Math.min(ZONE_HAUL_CARRY, Math.floor(p.n), to?.room ?? Infinity);
      if (!to || n < 1) break;
      const path = pathTo(c, to.dest);
      if (!path) break;
      p.n -= n;
      if (p.n <= 1e-9) piles.delete(i);
      job.carry = { res: p.res, n };
      job.dest = to.dest;
      job.zoneId = to.zoneId;
      job.phase = "carry";
      c.path = path;
      if (reserved.get(i) === c.id) reserved.delete(i);
      bump();
      return true;
    }
  }
  bump();
  endJob(c, job);
  return true;
}

// Home area: a random tile of one of the clan's home zones within `r` tiles of (tx, ty), or null.
// Winter: is tile i in one of the clan's Home areas (a heated home near it warms it, server/src/winter.ts)?
export function inHomeArea(clan: number, i: number): boolean {
  const z = zones.get(zoneOfTile.get(i) ?? -1);
  return !!z && z.kind === "home" && z.clan === clan;
}

export function homeAreaTileNear(clan: number, tx: number, ty: number, r: number): TileCoord | null {
  const list: number[] = [];
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== "home") continue;
    for (const i of z.tiles) if (Math.max(Math.abs((i % W()) - tx), Math.abs(Math.floor(i / W()) - ty)) <= r) list.push(i);
  }
  if (list.length === 0) return null;
  const i = list[Math.floor(Math.random() * list.length)];
  return { x: i % W(), y: Math.floor(i / W()) };
}

// Stardew phase 5d: the clan's Animal area tiles within `r` tiles of (tx, ty) (grazing ground for a house), at most
// `max` of them.
export function animalAreaTilesNear(clan: number, tx: number, ty: number, r: number, max = 200): number[] {
  const list: number[] = [];
  for (const z of zones.values()) {
    if (z.clan !== clan || z.kind !== "animal") continue;
    for (const i of z.tiles) {
      if (Math.max(Math.abs((i % W()) - tx), Math.abs(Math.floor(i / W()) - ty)) > r) continue;
      list.push(i);
      if (list.length >= max) return list;
    }
  }
  return list;
}

// A zone tile's harvest: a pile of its stock good (x the iron plow), or (hops) the item straight into the stores.
// Q7.8 crop rotation: what a harvest of `crop` is multiplied by on this tile, and what a rotating zone sows on it now
// (undefined: the zone's own crop).
const rotationMult = (c: CropRec | undefined, crop: CropId) => (c?.last !== undefined && c.last !== crop ? ROTATION_YIELD : 1);
// (Two peas and a quarter more: now and then a third.)
const whole = (n: number, mult: number) => (mult > 1 ? Math.floor(n + Math.random()) : Math.round(n));
function rotationCrop(z: ZoneRec, i: number, last: CropId | undefined): CropId | undefined {
  const own = z.crop ?? "wheat";
  if (!z.rotate || last !== own) return undefined;
  const roofed = roomAtIndex(i) !== null;
  return ROTATION_CROPS.find((c) => c !== own && cropGrowthMult(c, roofed) > 0);
}
function harvestYield(i: number, crop: CropId, clan: number, mult = 1) {
  const n = ZONE_CROP_YIELD[crop] * plowYieldMult(clan) * mult;
  const item = CROP_ITEM[crop];
  const res = CROP_RESOURCE[crop];
  if (item) withClan(clanById(clan), () => addItem(item, whole(n, mult)));
  else if (res) addPile(i, res, n, clan);
}

// Stardew phase 5d: a wheat harvest leaves hay (animal feed) in the clan's stores.
function addHay(clan: number, crop: CropId) {
  if (crop !== "wheat" || HAY_PER_WHEAT_HARVEST <= 0) return;
  withClan(clanById(clan), () => addItem("hay", HAY_PER_WHEAT_HARVEST));
}

// ---- snapshot / saves ----
export function zonesSnapshotFor(clan: number): ZonesSnapshot {
  for(const z of zones.values())if(z.siteNum){const site=[...sites.values()].find(s=>s.num===z.siteNum);if(site?.captured&&site.owner&&z.clan!==site.owner.clan){z.clan=site.owner.clan;bump();}}
  const stock = clanById(clan).stock as Record<string, number>;
  const out: ZonesSnapshot = { zones: [], crops: [], piles: [] };
  for (const z of zones.values()) {
    if(z.siteNum){const site=[...sites.values()].find(s=>s.num===z.siteNum);if(!site?.sighted)continue;}
    if(z.ruralKey&&(z.worldAnchor===undefined||!state.explored[z.worldAnchor]))continue;
    if (z.clan !== clan&&!z.siteNum&&!z.ruralKey) continue;
    const stored: Record<string, number> = {};
    for (const [k, v] of Object.entries(z.stored)) if ((v ?? 0) >= 1) stored[k] = Math.floor(Math.min(v ?? 0, stock[k] ?? 0));
    out.zones.push({
      id: z.id, kind: z.kind, name: z.name, ...(z.homePaused ? {homePaused:true} : {}), ...(z.patrol?{patrol:z.patrol}:{}), ...(z.crop ? { crop: z.crop } : {}), ...(z.rotate ? { rotate: true } : {}), ...(z.filters ? { filters: z.filters } : {}),
      tiles: rleEncode(Array.from(z.tiles).sort((a, b) => a - b)),
      ...(z.kind === "stockpile" ? { stored, capacity: Math.round(zoneCapacity(z)), used: Math.round(zoneUsed(z)) } : {}),
      ...(z.kind === "animal" ? { paddock: paddockSnapshot(z.id) } : {}),
    });
    for (const i of z.tiles) {
      const c = crops.get(i);
      if (c && c.stage > 0) out.crops.push(i, cropCode(c));
    }
  }
  // Stardew phase 5a: the clan's hero plots outside every zone.
  for (const [i, c] of crops) if (c.plot === clan && !zoneOfTile.has(i) && c.stage > 0) out.crops.push(i, cropCode(c));
  for (const [i, p] of piles) if (p.clan === clan && p.n >= 1) out.piles.push(i, (PILE_RESOURCES as readonly string[]).indexOf(p.res), Math.floor(p.n));
  return out;
}

// The snapshot field for this player, or null when nothing changed (at most every half second).
export function zonesPayloadFor(player: Player): string | null {
  const ruralSight=[...zones.values()].filter(z=>z.ruralKey&&z.worldAnchor!==undefined&&state.explored[z.worldAnchor]).map(z=>z.id).join(',');
  const sight=ruralSight+'|'+[...sites.values()].filter(s=>s.sighted).map(s=>`${s.num}:${s.captured}:${s.owner?.clan}`).join('|');
  if(townZoneSight.get(player)!==sight){townZoneSight.set(player,sight);sent.delete(player);}
  const s = sent.get(player);
  if (s && s.v === version) return null;
  const now = clockMs();
  if (s && now - s.at < ZONES_RESEND_MS) return null;
  sent.set(player, { v: version, at: now });
  return JSON.stringify(zonesSnapshotFor(player.clan ?? 0));
}

export function zonesForSave() {
  // Goods being carried are saved as piles where the carrier stands (jobs are not saved; the live game is untouched).
  const savedPiles = Array.from(piles, ([i, p]) => [i, p.res, Math.round(p.n * 1000) / 1000, p.clan] as [number, string, number, number]);
  for (const [id, job] of jobs) {
    const c = colonists.get(id);
    if (!job.carry || !c) continue;
    const t = tileOfPixel(c.x, c.y);
    const i = tileIndex(t.x, t.y);
    // This tile or a neighbour that is free or holds the same good.
    for (const j of [i, i + 1, i - 1, i + W(), i - W()]) {
      const at = savedPiles.find((p) => p[0] === j);
      if (at && at[1] !== job.carry.res) continue;
      if (at) at[2] += job.carry.n;
      else savedPiles.push([j, job.carry.res, job.carry.n, c.clan ?? 0]);
      break;
    }
  }
  return {
    orchardTrees:Array.from(orchardTrees.entries()),
    nextId: nextZoneId,
    zones: Array.from(zones.values()).map((z) => ({
      id: z.id, clan: z.clan, ...(z.siteNum?{siteNum:z.siteNum}:{}),...(z.ruralKey?{ruralKey:z.ruralKey,worldAnchor:z.worldAnchor}:{}), kind: z.kind, name: z.name, ...(z.homePaused ? {homePaused:true} : {}), crop: z.crop, ...(z.rotate ? { rotate: true } : {}), filters: z.filters, stored: z.stored,
      tiles: rleEncode(Array.from(z.tiles).sort((a, b) => a - b)),
    })),
    // Hero plots add [plot clan, crop index or -1] (older saves: 4-tuples, zone tiles only).
    crops: Array.from(crops, ([i, c]) => {
      // Gap closure G6: bit 2 of the tended field = fertilised.
      const base = [i, c.stage, Math.round(c.progress), (c.tended ? 1 : 0) | (c.fert ? 2 : 0) | (c.stand ? Math.round(c.stand * 10) << 2 : 0)];
      // Q7.8: a zone tile that rotates adds [-1 (no plot), its crop], and the crop it bore last comes seventh.
      if (c.plot === undefined && !c.crop && !c.last) return base;
      const more = [...base, c.plot ?? -1, c.crop ? CROPS.indexOf(c.crop) : -1];
      return c.last ? [...more, CROPS.indexOf(c.last)] : more;
    }),
    piles: savedPiles,
    // Animal paddocks: grass short of full, flattened [tile, permille] (older saves: none = full).
    grass: paddockGrassForSave(),
  };
}
export type ZonesSave = ReturnType<typeof zonesForSave>;

export function restoreZones(s: ZonesSave | undefined) {
  orchardTrees.clear(); for(const [i,t] of s?.orchardTrees??[]) orchardTrees.set(i,t);
  zones.clear();
  zoneOfTile.clear();
  crops.clear();
  piles.clear();
  jobs.clear();
  reserved.clear();
  retry.clear();
  lastStock.clear();
  deliveredSince.clear();
  nextZoneId = s?.nextId ?? 1;
  for (const z of s?.zones ?? []) {
    const rec: ZoneRec = { id: z.id, clan: z.clan, ...(z.siteNum?{siteNum:z.siteNum}:{}),...(z.ruralKey?{ruralKey:z.ruralKey,worldAnchor:z.worldAnchor}:{}), kind: z.kind, name: z.name, ...(z.homePaused ? {homePaused:true} : {}), tiles: new Set(), stored: { ...(z.stored ?? {}) } };
    if (z.crop) rec.crop = z.crop;
    if (z.rotate) rec.rotate = true;
    if (z.filters) rec.filters = [...z.filters];
    for (const i of rleDecode(z.tiles)) {
      if (i < 0 || i >= state.tiles.length || zoneOfTile.has(i)) continue;
      rec.tiles.add(i);
      zoneOfTile.set(i, rec.id);
    }
    if(rec.kind==='watch')rec.patrol=makeWatchRoute(rec.tiles);
    if (rec.tiles.size > 0) zones.set(rec.id, rec);
    nextZoneId = Math.max(nextZoneId, rec.id + 1);
  }
  for (const [i, stage, progress, tended, plot, cropIdx, lastIdx] of s?.crops ?? []) {
    if (!Number.isInteger(i) || i < 0 || i >= state.tiles.length) continue;
    const rec: CropRec = { stage, progress, tended: (tended & 1) === 1, ...((tended & 2) !== 0 ? { fert: true } : {}), ...(tended >> 2 ? { stand: (tended >> 2) / 10 } : {}) };
    if (typeof cropIdx === "number" && CROPS[cropIdx]) rec.crop = CROPS[cropIdx];
    if (typeof lastIdx === "number" && CROPS[lastIdx]) rec.last = CROPS[lastIdx];
    if (typeof plot === "number" && plot >= 0) {
      rec.plot = plot;
    } else if (!zoneOfTile.has(i)) continue;
    crops.set(i, rec);
  }
  for (const [i, res, n, clan] of s?.piles ?? []) if (i >= 0 && i < state.tiles.length) piles.set(i, { res, n, clan });
  restorePaddocks(s?.grass);
  bump();
}

// ---- Stardew phase 5a: hero tools on tiles (herolife.ts) ----
// The hero tills, sows, waters and harvests the tile it faces. Inside an own GROWING zone it works that zone's tile
// (the zone's crop; villagers with farming priority may tend / harvest it too). Anywhere else on open, unclaimed ground
// it makes a HERO PLOT: a crop tile owned by the hero's clan with its own crop, which villagers never touch (their
// jobs only walk zones), grows like a zone tile (half speed unless watered) and is saved with the crops.
export type HeroFarmAct = "till" | "sow" | "water" | "harvest";

// Snapshot code of a crop tile: stage (bits 0-2), tended / watered (bit 3), a plot's own crop index + 1 (bits 4+).
function cropCode(c: CropRec): number {
  return c.stage | (c.tended ? 8 : 0) | (c.crop ? (CROPS.indexOf(c.crop) + 1) << 4 : 0) | ((c.stand ?? 1) < 0.9 ? THIN_CROP : 0);
}

function heroZoneAt(i: number): ZoneRec | undefined {
  const id = zoneOfTile.get(i);
  return id === undefined ? undefined : zones.get(id);
}

// The crop an own growing zone at i grows (the hero sows that, with no seed used), or null outside zones.
export function heroZoneCrop(i: number, clan: number): CropId | null {
  const z = heroZoneAt(i);
  return z && z.clan === clan && z.kind === "growing" ? z.crop ?? "wheat" : null;
}

// Crop stage at i (0 = untilled) for the hero's tool choice.
export function heroCropStage(i: number): number {
  return crops.get(i)?.stage ?? CropStage.Untilled;
}

// Why the hero cannot do `act` at tile i ("" = it can).
export function heroFarmCheck(act: HeroFarmAct, i: number, clan: number): string {
  const x = i % W();
  const y = Math.floor(i / W());
  if (!inBounds(x, y)) return "Out of bounds";
  const z = heroZoneAt(i);
  if (z && z.clan !== clan) return "That field is another clan's";
  if (z && z.kind !== "growing") return `Not in a ${ZONE_KIND_LABEL[z.kind].toLowerCase()}`;
  const c = crops.get(i);
  if (c?.plot !== undefined && c.plot !== clan) return "That plot is another clan's";
  if (state.tiles[i] !== TileType.Empty || ownerAt(i) !== 0) return act === "till" ? "Only open ground can be tilled" : "No soil there";
  if (isForeignClanTile(x, y, clan)) return "That is another clan's land";
  const stage = c?.stage ?? CropStage.Untilled;
  switch (act) {
    case "till":
      return stage === CropStage.Untilled ? "" : "Already tilled";
    case "sow":
      return stage === CropStage.Tilled ? "" : stage === CropStage.Untilled ? "Till the soil first (hoe)" : "Already sown";
    case "water":
      return stage === CropStage.Untilled ? "Nothing to water: till it first" : stage === CropStage.Ripe ? "Ripe: harvest it" : c!.tended ? "Already watered" : "";
    case "harvest":
      return stage === CropStage.Ripe ? "" : "Nothing ripe there";
  }
}

// Does it (heroFarmCheck first). Harvest returns the yield (the hero's pack takes it).
// Agriculture extras: hops go straight into the clan's stores (res "hops"); grain / hemp into the hero's pack.
// Hero's garden (shared/src/cooking.ts): a harvest from the hero's own plot has a grade (gardenGrade: fertilised, the
// hero's farming level): items (hops, rare produce) go in at that grade, grain / hemp yield x the grade's value; a
// Fine rare harvest also gives one seed back. Zone tiles stay grade 1.
type FarmYield = { res: "grain" | "cotton" | "hops"; crop: CropId; n: number; grade: 1 | 2 | 3; seed?: boolean };
export function heroFarmApply(act: HeroFarmAct, i: number, clan: number, crop: CropId, farmLevel = 0): FarmYield | null {
  const z = heroZoneAt(i);
  const c = crops.get(i);
  let out: FarmYield | null = null;
  const stand = c?.stand ?? 1;
  if (act === "till") crops.set(i, { stage: CropStage.Tilled, progress: 0, tended: false, ...(z ? {} : { plot: clan }) });
  else if (c && act === "sow") Object.assign(c, { stage: CropStage.Sown, progress: 0, crop: z ? rotationCrop(z, i, c.last) : crop });
  else if (c && act === "water") c.tended = true;
  else if (c && act === "harvest") {
    const id = c.crop ?? z?.crop ?? "wheat";
    const item = CROP_ITEM[id], rotated = rotationMult(c, id);
    const grade = !z && c.plot === clan ? gardenGrade(!!c.fert, farmLevel) : 1;
    if (item) {
      const n = isRareCrop(id) ? ZONE_CROP_YIELD[id] : whole(ZONE_CROP_YIELD[id] * plowYieldMult(clan) * rotated * stand, rotated);
      const seed = isRareCrop(id) && grade === 3;
      withClan(clanById(clan), () => {
        addItem(item, n, grade);
        if (seed) addItem(RARE_SEED[id]!, 1);
      });
      out = { res: "hops", crop: id, n, grade, ...(seed ? { seed } : {}) };
    } else out = { res: CROP_RESOURCE[id] ?? "grain", crop: id, n: ZONE_CROP_YIELD[id] * plowYieldMult(clan) * rotated * stand * QUALITY_GRADES[grade - 1].value, grade };
    addHay(clan, id);
    Object.assign(c, { stage: CropStage.Tilled, progress: 0, tended: false, crop: undefined, fert: false, last: id, stand: undefined });
  }
  bump();
  return out;
}
// Q7b.7: the clan's ripe zone tiles near (tx, ty), at most `max`, from the nearest outwards along the field; with none
// ripe, its tilled ones waiting for seed.
export function miniField(clan: number, tx: number, ty: number, r: number, max: number): { i: number; x: number; y: number; ripe: boolean }[] {
  const far = (i: number) => Math.max(Math.abs((i % W()) - tx), Math.abs(Math.floor(i / W()) - ty));
  const all = (stage: number) => {
    const out: number[] = [];
    for (const z of zones.values()) if (z.clan === clan && z.kind === "growing") for (const i of z.tiles) if (crops.get(i)?.stage === stage && far(i) <= r) out.push(i);
    return out;
  };
  let ripe = true, pool = new Set(all(CropStage.Ripe));
  if (!pool.size) { ripe = false; pool = new Set(all(CropStage.Tilled)); }
  if (!pool.size) return [];
  // One piece of field, not scattered corners: spread from the nearest tile.
  const start = [...pool].sort((a, b) => far(a) - far(b) || a - b)[0], got: number[] = [];
  const queue = [start];
  pool.delete(start);
  while (queue.length && got.length < max) {
    const i = queue.shift()!;
    got.push(i);
    for (const j of [i - 1, i + 1, i - W(), i + W()]) if (pool.delete(j)) queue.push(j);
  }
  return got.map((i) => ({ i, x: i % W(), y: Math.floor(i / W()), ripe }));
}
// The hand-sown stand of a tile just sown.
export function setStand(i: number, stand: number) {
  const c = crops.get(i);
  if (c) c.stand = Math.round(stand * 10) / 10;
  bump();
}

// Gap closure G6: the hero's manure on tile i (tilled / sown / growing, own field or plot): fertilised until harvested,
// one manure from the stores (free with the gates open and none in store). "" = done, else why not.
export function heroFertilise(i: number, clan: number): string {
  const c = crops.get(i);
  const z = heroZoneAt(i);
  if (!c || (z && (z.clan !== clan || z.kind !== "growing")) || (c.plot !== undefined && c.plot !== clan) || (!z && c.plot === undefined)) return "Manure goes on your own tilled soil";
  if (c.stage === CropStage.Ripe) return "Ripe: harvest it";
  if (c.fert) return "Already fertilised";
  const ok = withClan(clanById(clan), () => (itemCount("manure") > 0 ? takeItem("manure", 1) : gatesOpen()));
  if (!ok) return "No manure in your stores (animals make it: collect it at their houses)";
  c.fert = true;
  bump();
  return "";
}

// Gap closure G2: the load a zone hauler is carrying (a stock resource key), or undefined (colonist snapshot).
export function zoneCarryOf(c: Colonist): string | undefined {
  const j = jobs.get(c.id);
  return j?.phase === "carry" && j.carry ? j.carry.res : undefined;
}

// The fruit trees of its own clan's Orchard zones that the Lodge at (tx, ty) reaches (the same square as its worker's).
setOrchardTreesNear((tx, ty, clan) => {
  const reach = ORCHARD_RANGE_PER_LEVEL * getBuildingLevel(tx, ty);
  let n = 0;
  for (const i of orchardTrees.keys()) if (state.tiles[i] === TileType.Empty && zones.get(zoneOfTile.get(i) ?? -1)?.clan === clan && Math.max(Math.abs(i % W() - tx), Math.abs(Math.floor(i / W()) - ty)) <= reach) n++;
  return n;
});

// ---- test hooks ----
// Gap closure G2: drop loose goods on a tile (haul tests).
export function debugAddPile(i: number, res: string, n: number, clan: number) {
  addPile(i, res, n, clan);
}
export function setOrchardTreeAge(x:number,y:number,days:number) {
  const tree=orchardTrees.get(tileIndex(x,y));
  if(tree){tree.planted=calendarDayNow()-Math.max(0,days);tree.last=-1;}
}
export function zonesDebug() {
  const stages = [0, 0, 0, 0, 0];
  let tended = 0;
  for (const z of zones.values()) {
    if (z.kind !== "growing") continue;
    for (const i of z.tiles) {
      stages[crops.get(i)?.stage ?? 0]++;
      if (crops.get(i)?.tended) tended++;
    }
  }
  return {
    tended,
    trees:Array.from(orchardTrees,([i,t])=>({x:i%W(),y:Math.floor(i/W()),...t})),
    zones: Array.from(zones.values()).map((z) => ({
      id: z.id, clan: z.clan, kind: z.kind, name: z.name, ...(z.homePaused ? {homePaused:true} : {}), crop: z.crop, filters: z.filters, size: z.tiles.size, stored: z.stored,
      ...(z.kind === "stockpile" ? { capacity: zoneCapacity(z), used: zoneUsed(z) } : {}),
    })),
    stages,
    piles: Array.from(piles, ([i, p]) => ({ x: i % W(), y: Math.floor(i / W()), res: p.res, n: p.n, clan: p.clan })),
    jobs: Array.from(jobs, ([id, j]) => ({ id, kind: j.kind, phase: j.phase, carry: j.carry ?? null })),
    // Stardew phase 5a: every crop tile the hero made or touched outside zones, and hero plots inside them.
    plots: Array.from(crops).filter(([, c]) => c.plot !== undefined).map(([i, c]) => ({ x: i % W(), y: Math.floor(i / W()), clan: c.plot, stage: c.stage, progress: c.progress, tended: c.tended, crop: c.crop ?? null, inZone: zoneOfTile.has(i), fert: !!c.fert })),
    // Gap closure G6: fertilised crop tiles.
    fertilised: Array.from(crops).filter(([, c]) => c.fert).map(([i]) => ({ x: i % W(), y: Math.floor(i / W()) })),
    version,
  };
}
// One crop tile: stage / progress / tended (Stardew phase 5a tests).
export function debugSetCropAt(i: number, set: { stage?: number; progress?: number; tended?: boolean }) {
  const c = crops.get(i);
  if (!c) return;
  if (typeof set.stage === "number") c.stage = set.stage;
  if (typeof set.progress === "number") c.progress = set.progress;
  if (typeof set.tended === "boolean") c.tended = set.tended;
  bump();
}
// Sets every crop of the zone at (x, y) (or all) to `stage` (Ripe: grown; Sown / Growing: progress at that stage).
export function debugSetCrops(stage: number, tended: boolean, zoneId?: number) {
  for (const z of zones.values()) {
    if (z.kind !== "growing" || (zoneId !== undefined && z.id !== zoneId)) continue;
    const grow = ZONE_CROP_GROW_TICKS[z.crop ?? "wheat"];
    for (const i of z.tiles) {
      if (stage === 0) crops.delete(i);
      else crops.set(i, { stage, progress: stage === CropStage.Ripe ? grow : stage === CropStage.Growing ? grow * CROP_SOWN_FRACTION : 0, tended });
    }
  }
  bump();
}

// Optional residential construction. Re-evaluate the painted area at dawn only.
// Stagger four-tile terraces and turn their lanes by row. Only painted, buildable ground is eligible.
// A missing cardinal wall within a residential block is a warning, never a build veto.
export function homeExposed(i:number){
 const x=i%W(),y=Math.floor(i/W());
 return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{
  for(let d=1;d<=24 && inBounds(x+d*dx,y+d*dy);d++){
   const t=state.tiles[tileIndex(x+d*dx,y+d*dy)];
   if(t===TileType.Wall || t===TileType.StoneWall || t===TileType.Rampart || isGateTile(t))return false;
  }return true;
 });
}
export function homeLane(z:ZoneRec,i:number):number[]|undefined{
 if(reserved.has(i))return;const x=i%W(),y=Math.floor(i/W()),row=Math.floor((y+z.id)/5);
 if ((y+z.id)%5!==0 || (x+z.id+row*2)%6!==0)return;
 const offsets:number[][]=[];streetLine(row%2?[1,0]:[0,1],row%2?[1,3]:[3,1],(x,y)=>offsets.push([x,y]));
 const lane:number[]=[];
 for(const [dx,dy] of offsets){if(!inBounds(x+dx,y+dy))return;const j=tileIndex(x+dx,y+dy);
 if(reserved.has(j)||!z.tiles.has(j)||ownerAt(j)!==0||isForeignClanTile(x+dx,y+dy,z.clan)||![TileType.Empty,TileType.Road].includes(state.tiles[j]))return;lane.push(j);}
 return lane;
}
// Find the next tile of a short connector after the cottage and lane are complete.
export function nextHomeRoad(z:ZoneRec,lane:number[]):number|undefined {
 const queue=[...lane],seen=new Set(queue),first=new Map<number,number>();
 for(let h=0;h<queue.length && h<256;h++){
  const i=queue[h],x=i%W(),y=Math.floor(i/W());
  for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
   if(!inBounds(x+dx,y+dy))continue;const j=tileIndex(x+dx,y+dy);
   if(seen.has(j)||reserved.has(j)||ownerAt(j)!==0||isForeignClanTile(x+dx,y+dy,z.clan))continue;seen.add(j);
   if(state.tiles[j]===TileType.Road && !z.tiles.has(j))return first.get(i);
   if(!z.tiles.has(j)||state.tiles[j]!==TileType.Empty && state.tiles[j]!==TileType.Road || homeLane(z,j) || constructionSites.has((x+dx)+","+(y+dy)))continue;
   const start=first.get(i)??(state.tiles[j]===TileType.Empty?j:undefined);if(start!==undefined)first.set(j,start);queue.push(j);
  }
 }
}
export function freeHomeLots(clan: number): Map<string,number> {
  const counts=new Map<string,number>();
  if(process.env.SWORN_HOME_LOTS==="0") return counts;
  const halls=townCentersOfClan(clan);
  for(const z of zones.values()) {
    if(z.kind!=="home" || z.clan!==clan || z.homePaused || z.siteNum!==undefined || z.ruralKey!==undefined) continue;
    for(const i of z.tiles) {
      const x=i%W(), y=Math.floor(i/W());
      if(!homeLane(z,i) || state.tiles[i]!==TileType.Empty || ownerAt(i)!==0 || constructionSites.has(x+","+y)) continue;

      let best:typeof halls[number]|undefined, d=Infinity;
      for(const h of halls){const n=(h.x-x)**2+(h.y-y)**2;if(n<d){best=h;d=n;}}
      if(best){const k=best.x+","+best.y;counts.set(k,(counts.get(k)??0)+1);}
    }
  }
  return counts;
}
export function planHomeDawn() {
  if (process.env.SWORN_HOME_LOTS === "0") return;
  const id = state.clan.id;
  const hero = [...players.values()].find(p => p.clan === id && !p.dead && !p.interior);
  if (!hero) return;
  const needsBed = [...colonists.values()].some(c => (c.clan ?? 0) === id && c.person && c.person.homeX < 0);
  for (const z of zones.values()) {
    if (z.homePaused || z.kind !== "home" || z.clan !== id || z.siteNum !== undefined || z.ruralKey !== undefined) continue;
    for (const i of z.tiles) {
      const x=i%W(), y=Math.floor(i/W());
      const lane=homeLane(z,i);if(!lane || ownerAt(i)!==0 || isForeignClanTile(x,y,id)) continue;

      if (!lane.every(j=>z.tiles.has(j) && (state.tiles[j]===TileType.Empty || state.tiles[j]===TileType.Road))) continue;
      if (state.tiles[i]===TileType.House || state.tiles[i]===TileType.BigHouse || state.tiles[i]===TileType.HouseLevel2) {
        const j=lane.find(j=>state.tiles[j]===TileType.Empty)??nextHomeRoad(z,lane);
        if(j===undefined) continue;
        if(!someoneStandsOn(j%W(),Math.floor(j/W())))handleSetTile(hero,j%W(),Math.floor(j/W()),TileType.Road,true);return; // quiet: nobody asked
      }
      if(needsBed && state.tiles[i]===TileType.Empty && !constructionSites.has(x+","+y)) {
        if(!someoneStandsOn(x,y))handleSetTile(hero,x,y,TileType.House,true);return;
      }
    }
  }
}
