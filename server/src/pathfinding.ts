import { gatePassable } from "./gateRules.js";
import { isWardPriest, isGuardOrMilitiaKind, isDormantGuardian, mobBodyRadius } from "./unitKinds.js";
import { coldSpeedMult, biomeSpeedMultiplier, isPaved, roadSpeedMultiplier } from "./groundSpeed.js";
import {conversationHeld} from './conversationHold.js';
import { noteStep } from "./traffic.js";
import { decks } from "./decks.js";
import { atFerry, ferryHop } from "./ferryHop.js";
import {compactObstacle,sceneryRadius} from "@colony/shared/sceneryCollision";
import { isFortPart, isLargeGate, fortAnchor, fortPartner, rampartTransition } from "@colony/shared/fortifications";
// pathfinding.ts: Walkability, quickest paths (A*), path following, and body separation (spatial hash).
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.

import { Biome, TileType, isGateTile, isSeaBeast, isRoadTile, isSolidTile, isWaterTile, PLAYER_HALF_SIZE, TILE_SIZE } from "@colony/shared/protocol";
import { WADE_ENTRY_TILES, WADE_STILL, WHITE_WATER_TILES, WaterDepth, waterFastAt } from "@colony/shared/water";
import { worldWater } from "./worldWater.js";
import type { Body, Mob, TileCoord } from "./types.js";
import {
  COLONIST_BODY_RADIUS, PATH_NODE_BUDGET, PATH_WAYPOINT_TOLERANCE_PX, COBBLE_SPEED_BONUS, ROAD_SPEED_BONUS, SEPARATION_ITERATIONS, SWAMP_SPEED_PENALTY,
  SEPARATION_WEIGHT_MOVING, SEPARATION_WEIGHT_STILL,
} from "./constants.js";
import { bodies, colonists, constructionSites, mobs, mobsAttackingThisTick, state } from "./state.js";
import {
  inBounds, placedFootprint, siteNumber, tileIndex, tileToPixelCenter, waterDepth,
} from "./tiles.js";
import { tileRegistryEpoch, chunksStamp, cachedPath, pathCacheKey, pathCacheStats, storePathChunks, pathDependencyChunks, CHUNK_TILES } from "./chunks.js";

const VERIFY_PATH_CACHE = process.env.COLONY_TEST_HOOKS === "1" && process.env.COLONY_PATH_CACHE_VERIFY === "1";





const WALKABLE = Uint8Array.from({ length: 256 }, (_, t) => t === TileType.Rampart || !isSolidTile(t as TileType) ? 1 : 0);
// Q3.0f: water is walkable where it is shallow (waterDepth), never where it is deep.
const WATER = Uint8Array.from({ length: 256 }, (_, t) => isWaterTile(t) ? 1 : 0);

// A blueprint is open ground until the building stands: its own tile and the ones it reserves. Not where the ground under
// it was shut already (a mine on its ore, a bridge over its water). Worked out again each tick there are sites.
let siteTick = -1, siteCount = -1;
const siteTiles = new Map<number, boolean>();
function siteGround(i: number): boolean | undefined {
  if (siteTick !== state.cycleTick || siteCount !== constructionSites.size) {
    siteTick = state.cycleTick;
    siteCount = constructionSites.size;
    siteTiles.clear();
    for (const s of constructionSites.values()) {
      if (s.upgrade) continue;
      const open = WALKABLE[s.prevTile] === 1 && s.prevTile !== TileType.Rampart && !WATER[s.prevTile];
      const size = placedFootprint(s.tx, s.ty), half = fortPartner(s.target);
      for (let y = 0; y < size.h; y++) for (let x = 0; x < size.w; x++) siteTiles.set(tileIndex(s.tx + x, s.ty + y), open);
      if (half) siteTiles.set(tileIndex(s.tx + half.dx, s.ty + half.dy), open);
    }
  }
  return siteTiles.get(i);
}
const SITE_TILE = Uint8Array.from({ length: 256 }, (_, t) => t === TileType.ConstructionSite || t === TileType.BuildingPart || isFortPart(t) ? 1 : 0);

export function isWalkableTile(tx: number, ty: number): boolean {
  if (!inBounds(tx, ty)) return false;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  if (SITE_TILE[t] && constructionSites.size > 0) {
    const open = siteGround(tileIndex(tx, ty));
    if (open !== undefined) return open;
  }
  // Gates: passable by their state, from the current mover's side (hostileMover).
  if (isGateTile(t)) {
    sawGate = true;
    return gatePassable(tileIndex(tx, ty), state.hostileMover);
  }
  if (WATER[t]) return (decks.size > 0 && decks.has(tileIndex(tx, ty))) || waterDepth(tx, ty) === WaterDepth.Shallow;
  return t === undefined ? !isSolidTile(t) : WALKABLE[t] === 1;
}
export function canStepTile(fx:number,fy:number,tx:number,ty:number,allowCompact=false):boolean {
 if(!inBounds(fx,fy)||!inBounds(tx,ty))return false;
 const from=state.tiles[tileIndex(fx,fy)],to=state.tiles[tileIndex(tx,ty)];
 if(!rampartTransition(from,to))return false;
 // Friendly defenders can cross the deck above a closed gate, but cannot descend through its locked doors.
 if(isLargeGate(from)&&!isLargeGate(to)&&to!==TileType.Rampart&&to!==TileType.WallLadder&&!gatePassable(tileIndex(fx,fy),state.hostileMover)&&!(constructionSites.size>0&&siteGround(tileIndex(fx,fy))))return false;
 if(isLargeGate(to)&&(from===TileType.Rampart||isLargeGate(from))&&!state.hostileMover){
   const a=fortAnchor((x,y)=>inBounds(x,y)?state.tiles[tileIndex(x,y)]:-1,tx,ty);
   return isLargeGate(state.tiles[tileIndex(a.x,a.y)]);
 }

 return allowCompact&&compactObstacle(to)||isWalkableTile(tx,ty);
}
// True ground collision, independent of the canopy or the tile reserved for construction.
// `box` retains the hero's existing square body against buildings. Soldiers use circular clearance.
export function bodyFitsPixel(px:number,py:number,radius=0,box=false,deck=false):boolean {
 if(px-radius<0||py-radius<0||px+radius>=state.WORLD_TILES_X*TILE_SIZE||py+radius>=state.WORLD_TILES_Y*TILE_SIZE)return false;
 const minX=Math.floor((px-radius)/TILE_SIZE),maxX=Math.floor((px+radius)/TILE_SIZE);
 const minY=Math.floor((py-radius)/TILE_SIZE),maxY=Math.floor((py+radius)/TILE_SIZE);
 for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
  const tile=state.tiles[tileIndex(x,y)],small=sceneryRadius(tile,x,y);
  if(small>0){
   const dx=Math.abs(px-(x+.5)*TILE_SIZE),dy=Math.abs(py-(y+.5)*TILE_SIZE);
   if(box){const ax=Math.max(0,dx-radius),ay=Math.max(0,dy-radius);if(ax*ax+ay*ay<small*small-1e-6)return false;}
   else if(dx*dx+dy*dy<(small+radius)*(small+radius)-1e-6)return false;
   continue;
  }
  if(deck&&isLargeGate(tile)&&!state.hostileMover)continue;
  if(isWalkableTile(x,y))continue;
  if(radius===0||box)return false;
  const dx=px-Math.max(x*TILE_SIZE,Math.min((x+1)*TILE_SIZE,px));
  const dy=py-Math.max(y*TILE_SIZE,Math.min((y+1)*TILE_SIZE,py));
  if(dx*dx+dy*dy<radius*radius-1e-6)return false;
 }
 return true;
}
export function canStepPixel(fx:number,fy:number,tx:number,ty:number,radius=0,box=false):boolean {
 const x=Math.floor(fx/TILE_SIZE),y=Math.floor(fy/TILE_SIZE),nx=Math.floor(tx/TILE_SIZE),ny=Math.floor(ty/TILE_SIZE);
 if(Math.abs(nx-x)>1||Math.abs(ny-y)>1)return false;
 if(!inBounds(x,y)||!inBounds(nx,ny))return false;
 const diagonal=x!==nx&&y!==ny;
 const topology=diagonal?(canStepTile(x,y,nx,y,true)&&canStepTile(nx,y,nx,ny,true))||(canStepTile(x,y,x,ny,true)&&canStepTile(x,ny,nx,ny,true)):canStepTile(x,y,nx,ny,true);
 if(!topology)return false;
 const from=state.tiles[tileIndex(x,y)],to=state.tiles[tileIndex(nx,ny)];
 // Keep the common point-body/open-ground case as cheap as the original check.
 if(radius===0&&!compactObstacle(from)&&!compactObstacle(to)&&!diagonal)return true;
 const deck=(from===TileType.Rampart||isLargeGate(from))&&!state.hostileMover;
 const steps=Math.max(1,Math.ceil(Math.hypot(tx-fx,ty-fy)/4));
 for(let k=1;k<=steps;k++)if(!bodyFitsPixel(fx+(tx-fx)*k/steps,fy+(ty-fy)*k/steps,radius,box,deck))return false;
 // A hero's whole body must remain on a wall deck, just as in the old four-corner check.
 if(box&&(from===TileType.Rampart||isLargeGate(from)||to===TileType.Rampart||isLargeGate(to))){
  for(const ox of [-radius,radius])for(const oy of [-radius,radius])if(!canStepTile(x,y,Math.floor((tx+ox)/TILE_SIZE),Math.floor((ty+oy)/TILE_SIZE),true))return false;
 }
 return true;
}

// Set when isWalkableTile looked at a gate: findPath does not cache that search.
let sawGate = false;
// A search that ran out of node budget floods PATH_NODE_BUDGET tiles (large maps only), and a unit with an out of reach
// post asked again every tick: ten of them made a tick take 150 ms. Remember such a failure for a while, gates or not.
const OVER_BUDGET_RETRY_TICKS = 200;
let retryTick = -1;
// Asked again and still over budget (a post right across a huge map): wait twice as long each time, up to this.
const OVER_BUDGET_RETRY_MAX_TICKS = 1600;
const overBudget = new Map<number, { epoch: number; until: number; wait: number; around?: Int32Array; stamp?: number }>();

// When a whole town sets off in the same tick (dusk, dawn, a fresh load), its routes are worked out over a few ticks: at
// most this many a tick. False: ask again next tick.
const CROWD_SEARCHES_PER_TICK = 4;
let crowdTick = -1, crowdSearches = 0;
export function crowdSearchTurn(): boolean {
  if (crowdTick !== state.cycleTick) { crowdTick = state.cycleTick; crowdSearches = 0; }
  return crowdSearches++ < CROWD_SEARCHES_PER_TICK;
}

export function findAdjacentWalkable(tx: number, ty: number): TileCoord | null {
  const neighbors = [
    { x: tx + 1, y: ty },
    { x: tx - 1, y: ty },
    { x: tx, y: ty + 1 },
    { x: tx, y: ty - 1 },
  ];
  for (const n of neighbors) {
    if (isWalkableTile(n.x, n.y)) return n;
  }
  return null;
}

export function adjacentTilesOfType(tx: number, ty: number, type: TileType): TileCoord[] {
  const neighbors = [
    { x: tx + 1, y: ty },
    { x: tx - 1, y: ty },
    { x: tx, y: ty + 1 },
    { x: tx, y: ty - 1 },
  ];
  return neighbors.filter((n) => inBounds(n.x, n.y) && state.tiles[tileIndex(n.x, n.y)] === type);
}
// blocked (optional, forts phase E wagon detours): extra tiles this search treats as unwalkable.
// Q4c.4: over the water by one of the clan's ferries when there is no way on foot, or a much longer one.
export function findPath(start: TileCoord, goal: TileCoord, blocked?: (x: number, y: number) => boolean): TileCoord[] | null {
  const walk = walkPath(start, goal, blocked);
  if (blocked || (walk && !ferryHop.shorter(start, goal, walk.length))) return walk;
  return ferryHop.path(start, goal, walkPath) ?? walk;
}
export function walkPath(start: TileCoord, goal: TileCoord, blocked?: (x: number, y: number) => boolean): TileCoord[] | null {
  if (start.x === goal.x && start.y === goal.y) return [];
  // A tile-centre search cannot end inside a static solid. Compact scenery now has usable edges,
  // but those require a pixel route; do not flood the whole map looking for its blocked centre.
  if(Number.isInteger(goal.x)&&Number.isInteger(goal.y)&&inBounds(goal.x,goal.y)){
    const tile=state.tiles[tileIndex(goal.x,goal.y)];
    if(!WALKABLE[tile]&&!isGateTile(tile)&&!isFortPart(tile)&&!(SITE_TILE[tile]&&isWalkableTile(goal.x,goal.y))&&!(WATER[tile]&&isWalkableTile(goal.x,goal.y)))return null;
  }
  // World streaming phase 1: an unchanged region gives the same answer as last time (see chunks.ts).
  const cacheable = !blocked && inBounds(start.x, start.y) && inBounds(goal.x, goal.y);
  const ck = cacheable ? pathCacheKey(tileIndex(start.x, start.y), tileIndex(goal.x, goal.y), state.hostileMover) : 0;
  if (cacheable) {
    const hit = cachedPath(ck);
    if (hit !== undefined) {
      // Test runs with COLONY_PATH_CACHE_VERIFY=1: every hit is checked against a fresh search.
      if (VERIFY_PATH_CACHE) {
        const fresh = searchPath(start, goal, blocked).path;
        if (JSON.stringify(fresh) !== JSON.stringify(hit)) pathCacheStats.mismatches++;
      }
      return hit;
    }
  }
  let wait = OVER_BUDGET_RETRY_TICKS;
  if (cacheable) {
    let failed = overBudget.get(ck);
    // The walls round a sealed-off goal changed (a door broken in): look again at once.
    if (failed?.around && chunksStamp(failed.around) !== failed.stamp) { overBudget.delete(ck); failed = undefined; }
    if (failed) {
      const left = failed.until - state.cycleTick;
      if (failed.epoch === tileRegistryEpoch() && left > 0 && left <= failed.wait) return null;
      // Units that failed in the same tick would all search again in the same tick too: one retry a tick, the rest wait.
      if (failed.epoch === tileRegistryEpoch() && retryTick === state.cycleTick) return null;
      retryTick = state.cycleTick;
      if (failed.epoch === tileRegistryEpoch()) wait = Math.min(OVER_BUDGET_RETRY_MAX_TICKS, failed.wait * 2);
      overBudget.delete(ck);
    }
  }
  const prevSawGate = sawGate;
  sawGate = false;
  const result = searchPath(start, goal, blocked);
  if (cacheable && result.over) {
    // A sealed-off goal is cheap to check again, and may open any time (a gate): no longer wait for that.
    if (result.sealed) wait = OVER_BUDGET_RETRY_TICKS;
    overBudget.set(ck, { epoch: tileRegistryEpoch(), until: state.cycleTick + wait, wait, ...(result.sealed ? { around: sealedRound, stamp: chunksStamp(sealedRound) } : {}) });
    if (overBudget.size > 2000) overBudget.delete(overBudget.keys().next().value!);
  }
  // A sealed goal's chunks cover only the start's side, not the walls round the goal: the cache would not notice them
  // coming down. The retry wait above remembers it instead.
  if (cacheable && !sawGate && !result.sealed) storePathChunks(ck, result.path, result.chunks);
  sawGate = prevSawGate || sawGate;
  return result.path;
}

interface SearchWorkspace {
  width: number; height: number; generation: number; columns: number;
  seen: Uint32Array; parents: Int32Array; cost: Int32Array; closed: Uint32Array;
  heapKey: Float64Array; heapNode: Int32Array;
  chunkSeen: Uint32Array; chunks: Int32Array; chunkCount: number;
}
// Searches are synchronous. A small pool also protects the workspace if a blocked callback starts
// another search. Returned paths own their coordinates; only cache dependency scratch is borrowed.
const searchWorkspaces: SearchWorkspace[] = [];
let searchDepth = 0;
const PROFILE_PATHS = process.env.COLONY_TEST_HOOKS === "1" || process.env.COLONY_PERF === "1";
export const pathSearchStats = { searches: 0, visited: 0, maxVisited: 0, totalMs: 0, maxMs: 0, budgetExceeded: 0 };
function searchChunk(w: SearchWorkspace, c: number) {
  if (w.chunkSeen[c] === w.generation) return;
  w.chunkSeen[c] = w.generation;
  w.chunks[w.chunkCount++] = c;
}
function searchDependencies(w: SearchWorkspace, x: number, y: number) {
  const cx = x >>> 5, cy = y >>> 5, c = cy * w.columns + cx;
  searchChunk(w, c);
  // Match the old cache's visited tile AND its four neighbours, including unexpanded nodes.
  if ((x & 31) === 0 && x > 0) searchChunk(w, c - 1);
  if ((x & 31) === 31 && x < w.width - 1) searchChunk(w, c + 1);
  if ((y & 31) === 0 && y > 0) searchChunk(w, c - w.columns);
  if ((y & 31) === 31 && y < w.height - 1) searchChunk(w, c + w.columns);
}
// A goal inside a closed compound is found out from its own side: the few tiles that lead to it run out long before the
// search from the start has flooded its whole budget. Asked once a search has already looked at SEALED_CHECK_AT tiles.
const SEALED_CHECK_AT = 2000;
const SEALED_MAX_TILES = 1500;
let sealedRound: Int32Array = new Int32Array(0); // the chunks holding the last sealed-off goal and its walls
function goalSealedOff(start: TileCoord, goal: TileCoord): boolean {
  const W = state.WORLD_TILES_X, from = start.y * W + start.x;
  const queue = [goal.y * W + goal.x], seen = new Set(queue);
  for (let head = 0; head < queue.length; head++) {
    if (queue[head] === from || queue.length > SEALED_MAX_TILES) return false;
    const x = queue[head] % W, y = Math.floor(queue[head] / W);
    for (let d = 0; d < 4; d++) {
      const px = x + (d === 0 ? 1 : d === 1 ? -1 : 0), py = y + (d === 2 ? 1 : d === 3 ? -1 : 0), i = py * W + px;
      // The step INTO (x, y): gates and ramparts are not the same both ways.
      if (seen.has(i) || !canStepTile(px, py, x, y)) continue;
      seen.add(i);
      queue.push(i);
    }
  }
  sealedRound = pathDependencyChunks(seen);
  return true;
}
// Walking time per tile, in twentieths of a plain tile's. Up to FAR_TILES the way found is the quickest there is (the
// estimate of the way left assumes a road all along it).
const STEP_COST = 20;
const ROAD_STEP_COST = STEP_COST / (1 + ROAD_SPEED_BONUS), COBBLE_STEP_COST = STEP_COST / (1 + COBBLE_SPEED_BONUS);
const KEY_SCALE = 2 ** 20;
// Trips of this many tiles and more are searched more greedily: about 3% longer ways on the 1024 map, found 3 times as fast.
const FAR_TILES = 150;
const FAR_GUESS = 23;
// Q3.0h: a step into shallow water (deep water is not walkable at all). Wading is slower, getting in costs a few tiles
// more (a bridge or ford that near is taken instead), and white water costs far more (crossed only with no other way).
const WADE_STEP_COST = Math.round(STEP_COST / WADE_STILL);
function wadeStepCost(x: number, y: number, entering: boolean): number {
  const fast = worldWater?.fast?.length && waterFastAt(worldWater, x + .5, y + .5);
  return WADE_STEP_COST + (entering ? WADE_ENTRY_TILES * STEP_COST : 0) + (fast ? WHITE_WATER_TILES * STEP_COST : 0);
}
function searchPath(start: TileCoord, goal: TileCoord, blocked?: (x: number, y: number) => boolean): { path: TileCoord[] | null; chunks: Int32Array; over?: boolean; sealed?: boolean } {
  const width = state.WORLD_TILES_X, height = state.WORLD_TILES_Y, size = width * height;
  // Normal game coordinates are integral. Retain the old behaviour for unusual diagnostic callers.
  if (!Number.isInteger(start.x) || !Number.isInteger(start.y) || !Number.isInteger(goal.x) || !Number.isInteger(goal.y)) {
    const old = legacySearchPath(start, goal, blocked);
    return { path: old.path, chunks: pathDependencyChunks(old.visited) };
  }
  if (!inBounds(start.x, start.y) || !inBounds(goal.x, goal.y)) return { path: null, chunks: new Int32Array() };
  const slot = searchDepth++;
  let w = searchWorkspaces[slot];
  if (!w || w.width !== width || w.height !== height) {
    const columns = Math.ceil(width / CHUNK_TILES), count = columns * Math.ceil(height / CHUNK_TILES);
    w = {
      width, height, columns, generation: 0, seen: new Uint32Array(size), parents: new Int32Array(size), cost: new Int32Array(size), closed: new Uint32Array(size),
      heapKey: new Float64Array(1024), heapNode: new Int32Array(1024), chunkSeen: new Uint32Array(count), chunks: new Int32Array(count), chunkCount: 0,
    };
    searchWorkspaces[slot] = w;
  }
  w.generation = (w.generation + 1) >>> 0;
  if (!w.generation) { w.seen.fill(0); w.closed.fill(0); w.chunkSeen.fill(0); w.generation = 1; }
  w.chunkCount = 0;
  const began = PROFILE_PATHS ? performance.now() : 0;
  const { seen, closed, parents, cost, generation } = w;
  const first = start.y * width + start.x, target = goal.y * width + goal.x;
  // Roads speed up the colony's own people only (advanceAlongPath).
  const roadCost = state.hostileMover ? STEP_COST : ROAD_STEP_COST, cobbleCost = state.hostileMover ? STEP_COST : COBBLE_STEP_COST;
  let heapSize = 0, expanded = 0, reached = 1;
  const push = (key: number, node: number) => {
    if (heapSize === w.heapKey.length) {
      const keys = new Float64Array(heapSize * 2), nodes = new Int32Array(heapSize * 2);
      keys.set(w.heapKey); nodes.set(w.heapNode);
      w.heapKey = keys; w.heapNode = nodes;
    }
    const keys = w.heapKey, nodes = w.heapNode;
    let at = heapSize++;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (keys[up] <= key) break;
      keys[at] = keys[up]; nodes[at] = nodes[up];
      at = up;
    }
    keys[at] = key; nodes[at] = node;
  };
  const pop = (): number => {
    const keys = w.heapKey, nodes = w.heapNode, top = nodes[0], key = keys[--heapSize], node = nodes[heapSize];
    let at = 0;
    for (;;) {
      let next = at * 2 + 1;
      if (next >= heapSize) break;
      if (next + 1 < heapSize && keys[next + 1] < keys[next]) next++;
      if (keys[next] >= key) break;
      keys[at] = keys[next]; nodes[at] = nodes[next];
      at = next;
    }
    keys[at] = key; nodes[at] = node;
    return top;
  };
  // Lowest (cost so far + estimated walk still to go) first; between equals the one nearer the goal, then the newest: on
  // open ground the search walks straight there instead of flooding every equally short way.
  const guess = Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y) > FAR_TILES ? FAR_GUESS : roadCost;
  const keyOf = (c: number, x: number, y: number) => {
    const left = (Math.abs(goal.x - x) + Math.abs(goal.y - y)) * guess;
    return (c + left) * KEY_SCALE + left;
  };
  seen[first] = generation; cost[first] = 0;
  push(keyOf(0, start.x, start.y), first);
  searchDependencies(w, start.x, start.y);
  let over = false;
  try {
    while (heapSize > 0) {
      const current = pop();
      if (closed[current] === generation) continue;
      closed[current] = generation;
      const x = current % width, y = (current - x) / width;
      if (current === target) {
        const path: TileCoord[] = [];
        for (let back = current; back !== first; back = parents[back]) path.push({ x: back % width, y: Math.floor(back / width) });
        path.reverse();
        return { path, chunks: w.chunks.subarray(0, w.chunkCount) };
      }
      if (++expanded > PATH_NODE_BUDGET) { over = true; if (PROFILE_PATHS) pathSearchStats.budgetExceeded++; break; }
      if (expanded === SEALED_CHECK_AT && !blocked && goalSealedOff(start, goal)) return { path: null, chunks: w.chunks.subarray(0, w.chunkCount), over: true, sealed: true };
      for (let direction = 0; direction < 4; direction++) {
        const nx = x + (direction === 0 ? 1 : direction === 1 ? -1 : 0);
        const ny = y + (direction === 2 ? 1 : direction === 3 ? -1 : 0);
        if (!canStepTile(x, y, nx, ny)) continue;
        if (blocked && blocked(nx, ny) && !(nx === goal.x && ny === goal.y)) continue;
        const next = ny * width + nx;
        if (closed[next] === generation) continue;
        let step = isPaved(state.tiles[next] as TileType) ? cobbleCost : isRoadTile(state.tiles[next] as TileType) ? roadCost : STEP_COST;
        if (WATER[state.tiles[next]]) step = wadeStepCost(nx, ny, !WATER[state.tiles[current]]);
        else if (state.biomes[next] === Biome.Swamp) step = Math.round(step / (1 - SWAMP_SPEED_PENALTY));
        const c = cost[current] + step;
        if (seen[next] === generation) { if (c >= cost[next]) continue; }
        else { seen[next] = generation; reached++; searchDependencies(w, nx, ny); }
        cost[next] = c; parents[next] = current;
        push(keyOf(c, nx, ny), next);
      }
    }
    return { path: null, chunks: w.chunks.subarray(0, w.chunkCount), over };
  } finally {
    searchDepth--;
    if (PROFILE_PATHS) {
      const ms = performance.now() - began;
      pathSearchStats.searches++; pathSearchStats.visited += reached;
      pathSearchStats.maxVisited = Math.max(pathSearchStats.maxVisited, reached);
      pathSearchStats.totalMs += ms; pathSearchStats.maxMs = Math.max(pathSearchStats.maxMs, ms);
    }
  }
}

function legacySearchPath(start: TileCoord, goal: TileCoord, blocked?: (x: number, y: number) => boolean): { path: TileCoord[] | null; visited: Set<number> } {
  const key = (t: TileCoord) => t.y * state.WORLD_TILES_X + t.x;
  const visited = new Set<number>([key(start)]);
  const parent = new Map<number, TileCoord>();
  const queue: TileCoord[] = [start];

  // Node budget: a request can never stall a tick on a huge map (a 160 map has 25.6k tiles in all, so
  // it is never reached there). Over budget = no path, like an unreachable goal.
  for (let head = 0; head < queue.length; head++) {
    if (head > PATH_NODE_BUDGET) return { path: null, visited };
    const current = queue[head];
    const neighbors = [
      { x: current.x + 1, y: current.y },
      { x: current.x - 1, y: current.y },
      { x: current.x, y: current.y + 1 },
      { x: current.x, y: current.y - 1 },
    ];
    for (const n of neighbors) {
      if (!canStepTile(current.x,current.y,n.x,n.y)) continue;
      if (blocked && blocked(n.x, n.y) && !(n.x === goal.x && n.y === goal.y)) continue;
      const k = key(n);
      if (visited.has(k)) continue;
      visited.add(k);
      parent.set(k, current);
      if (n.x === goal.x && n.y === goal.y) {
        const path: TileCoord[] = [n];
        let back = current;
        while (!(back.x === start.x && back.y === start.y)) {
          path.push(back);
          back = parent.get(key(back))!;
        }
        path.reverse();
        return { path, visited };
      }
      queue.push(n);
    }
  }
  return { path: null, visited };
}

export function advanceAlongPath(
  entity: { x: number; y: number; path: TileCoord[] },
  dt: number,
  speed: number
) {
  if (entity.path.length === 0 || atFerry(entity, TILE_SIZE)) return;
  // A gate on the path closed (or was locked) since it was planned: drop the path so the mover replans.
  const nextTile = entity.path[0];
  if (inBounds(nextTile.x, nextTile.y) && isGateTile(state.tiles[tileIndex(nextTile.x, nextTile.y)]) && !canStepTile(Math.floor(entity.x/TILE_SIZE),Math.floor(entity.y/TILE_SIZE),nextTile.x,nextTile.y)) {
    entity.path = [];
    return;
  }
  const cx=Math.floor(entity.x/TILE_SIZE),cy=Math.floor(entity.y/TILE_SIZE);
  if(!canStepTile(cx,cy,nextTile.x,nextTile.y)){entity.path=[];return;}
  const target = tileToPixelCenter(entity.path[0]);
  const ddx = target.x - entity.x;
  const ddy = target.y - entity.y;
  const dist = Math.hypot(ddx, ddy);
  // The road bonus is for colonists only (players move by input, mobs never get it).
  const id = (entity as { id?: string }).id ?? "";
  const isColonist = colonists.get(id) === entity;
  // Winter: a colonist out in the cold without warm clothes is slower (winter.ts).
  const road = isColonist ? roadSpeedMultiplier(entity.x, entity.y) * coldSpeedMult(id) : 1;
  const step = speed * biomeSpeedMultiplier(entity.x, entity.y, ddx, ddy) * road * dt;
  if (dist <= step) {
    entity.x = target.x;
    entity.y = target.y;
    entity.path.shift();
    if (isColonist) noteStep((entity as { clan?: number }).clan ?? 0, nextTile.x, nextTile.y);
  } else if (entity.path.length > 1 && dist <= PATH_WAYPOINT_TOLERANCE_PX) {
    // Close enough to a waypoint that isn't the last: move on toward the next one. Bodies pushing each
    // other apart can never all stand on one tile centre, and used to orbit it forever (a squad stuck
    // in a knot on its way to its formation). Tile centres of a 4-connected path are edge-adjacent, so
    // the straight line from anywhere in this tile to the next centre stays on those two tiles.
    entity.path.shift();
    if (isColonist) noteStep((entity as { clan?: number }).clan ?? 0, nextTile.x, nextTile.y);
    const next = tileToPixelCenter(entity.path[0]);
    const nd = Math.hypot(next.x - entity.x, next.y - entity.y);
    if (nd > 0) {
      const s = Math.min(step, nd);
      const nx=entity.x+((next.x-entity.x)/nd)*s,ny=entity.y+((next.y-entity.y)/nd)*s;
      if(canStepPixel(entity.x,entity.y,nx,ny)){entity.x=nx;entity.y=ny;}
    }
  } else {
    entity.x += (ddx / dist) * step;
    entity.y += (ddy / dist) * step;
  }
}

export function collectBodies() {
  bodies.length = 0;
  for (const c of colonists.values()) {
    if (!isGuardOrMilitiaKind(c.kind) && !(c.kind === "bishop" && !isWardPriest(c))) continue;
    const still = c.state === "attacking" || c.state === "idle";
    bodies.push({ e: c, r: COLONIST_BODY_RADIUS, w: conversationHeld(c) ? 0 : still ? SEPARATION_WEIGHT_STILL : SEPARATION_WEIGHT_MOVING });
  }
  for (const m of mobs.values()) {
    if (isDormantGuardian(m) || (m.isDeserter && !m.deserterActive) || m.passive || isSeaBeast(m.kind)) continue;
    const still = mobsAttackingThisTick.has(m.id);
    bodies.push({ e: m, r: mobBodyRadius(m), w: conversationHeld(m) ? 0 : still ? SEPARATION_WEIGHT_STILL : SEPARATION_WEIGHT_MOVING, mob: true });
  }
}

// The cells rebuildBodyHash filled last time: only those go back to -1 (a fill of the whole map was ~1.3 ms a
// tick on a 2048 map). A new cellHead array (setWorldSize) is filled whole once.
let bodyCells: number[] = [];
let bodyCellsOf: Int32Array | null = null;
export function rebuildBodyHash() {
  if (bodyCellsOf !== state.cellHead) {
    state.cellHead.fill(-1);
    bodyCellsOf = state.cellHead;
  } else {
    for (const cell of bodyCells) state.cellHead[cell] = -1;
  }
  bodyCells = [];
  if (state.cellNext.length < bodies.length) state.cellNext = new Int32Array(bodies.length * 2);
  for (let i = 0; i < bodies.length; i++) {
    const tx = Math.floor(bodies[i].e.x / TILE_SIZE);
    const ty = Math.floor(bodies[i].e.y / TILE_SIZE);
    if (!inBounds(tx, ty)) {
      state.cellNext[i] = -1;
      continue;
    }
    const cell = tileIndex(tx, ty);
    if (state.cellHead[cell] < 0) bodyCells.push(cell);
    state.cellNext[i] = state.cellHead[cell];
    state.cellHead[cell] = i;
  }
}

// Moves a body by (dx, dy) unless that would put its centre on a solid tile.
export function nudgeBody(b: Body, dx: number, dy: number) {
  const prevMover = state.hostileMover;
  const prevOwner = state.moverOwner;
  state.hostileMover = b.mob === true;
  state.moverOwner = b.mob === true ? siteNumber((b.e as Mob).siteId) : 0;
  const nx = b.e.x + dx;
  const ny = b.e.y + dy;
  // Phase H: never nudged through the corner between two diagonal solid tiles (moat / wall lines).
  const step=(x:number,y:number)=>canStepPixel(b.e.x,b.e.y,x,y);
  const cornerCut = !step(nx,b.e.y) && !step(b.e.x,ny);
  if (!cornerCut && step(nx,ny)) {
    b.e.x = nx;
    b.e.y = ny;
  } else if (step(nx,b.e.y)) {
    b.e.x = nx;
  } else if (step(b.e.x,ny)) {
    b.e.y = ny;
  }
  state.hostileMover = prevMover;
  state.moverOwner = prevOwner;
}

// Push-apart relaxation over every overlapping pair (allies and enemies alike).
const SEPARATION_BIG_CROWD = 1500;

export function separateBodies() {
  collectBodies();
  // Perf: a huge crowd gets one relaxation pass (units overlap a little more in a 3k v 3k fight; small games unchanged).
  const iterations = bodies.length > SEPARATION_BIG_CROWD ? 1 : SEPARATION_ITERATIONS;
  for (let iter = 0; iter < iterations; iter++) {
    rebuildBodyHash();
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      const tx = Math.floor(a.e.x / TILE_SIZE);
      const ty = Math.floor(a.e.y / TILE_SIZE);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!inBounds(tx + ox, ty + oy)) continue;
          for (let j = state.cellHead[tileIndex(tx + ox, ty + oy)]; j >= 0; j = state.cellNext[j]) {
            if (j <= i) continue;
            const b = bodies[j];
            let dx = b.e.x - a.e.x;
            let dy = b.e.y - a.e.y;
            const min = a.r + b.r;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            let d = Math.sqrt(d2);
            if (d < 0.01) {
              // Exactly stacked: split along a fixed per-pair direction.
              const ang = (i * 7 + j * 13) * 0.61803;
              dx = Math.cos(ang);
              dy = Math.sin(ang);
              d = 1;
            }
            const overlap = min - Math.sqrt(d2);
            if (a.w + b.w === 0) continue;
            const share = overlap / (a.w + b.w);
            if(a.w) nudgeBody(a, (-dx / d) * share * a.w, (-dy / d) * share * a.w);
            if(b.w) nudgeBody(b, (dx / d) * share * b.w, (dy / d) * share * b.w);
          }
        }
      }
    }
  }
  mobsAttackingThisTick.clear();
}

// A hero caught inside something solid (built over the edge of their body, finished around them on a site they stood
// on, a tree grown under them) cannot take a step: every step from inside is refused. The nearest spot where the body
// fits that they could have stepped to: short pushes first, then further out. Never through a wall, a closed gate or
// up onto a rampart. Null: the body already fits, or nothing is free within 6 tiles.
function stepsFrom(tx: number, ty: number): Set<number> {
  // Standing inside something solid (a building finished around them), they first get out of that one thing.
  const solid = isWalkableTile(tx, ty) ? -1 : state.tiles[tileIndex(tx, ty)];
  const seen = new Set([tileIndex(tx, ty)]), queue: [number, number][] = [[tx, ty]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    const within = !isWalkableTile(x, y);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inBounds(nx, ny) || Math.max(Math.abs(nx - tx), Math.abs(ny - ty)) > 7) continue;
      const i = tileIndex(nx, ny);
      if (seen.has(i) || !(canStepTile(x, y, nx, ny) || (within && state.tiles[i] === solid))) continue;
      seen.add(i);
      queue.push([nx, ny]);
    }
  }
  return seen;
}
export function unstuckSpot(px: number, py: number): { x: number; y: number } | null {
  const under = inBounds(Math.floor(px / TILE_SIZE), Math.floor(py / TILE_SIZE)) ? state.tiles[tileIndex(Math.floor(px / TILE_SIZE), Math.floor(py / TILE_SIZE))] : 0;
  const deck = (under === TileType.Rampart || isLargeGate(under)) && !state.hostileMover;
  const fits = (x: number, y: number) => bodyFitsPixel(x, y, PLAYER_HALF_SIZE, true, deck);
  // The map edge clamp leaves the body exactly touching it, which is not stuck.
  const clear = (v: number, tiles: number) => Math.min(v, tiles * TILE_SIZE - PLAYER_HALF_SIZE - 0.01);
  if (fits(clear(px, state.WORLD_TILES_X), clear(py, state.WORLD_TILES_Y))) return null;
  const tx = Math.floor(px / TILE_SIZE), ty = Math.floor(py / TILE_SIZE);
  if (!inBounds(tx, ty)) return null;
  const reach = stepsFrom(tx, ty);
  for (let d = 2; d <= TILE_SIZE * 6; d += 2) {
    const n = d < TILE_SIZE ? 8 : 24;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = px + Math.round(Math.cos(a) * d), y = py + Math.round(Math.sin(a) * d);
      if (fits(x, y) && reach.has(tileIndex(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)))) return { x, y };
    }
  }
  return null;
}

export function collidesAt(px: number, py: number, fromX?:number, fromY?:number): boolean {
  return fromX!==undefined&&fromY!==undefined
    ? !canStepPixel(fromX,fromY,px,py,PLAYER_HALF_SIZE,true)
    : !bodyFitsPixel(px,py,PLAYER_HALF_SIZE,true);
}
