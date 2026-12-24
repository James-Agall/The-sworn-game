// Q4b.2 the host travels on the world map. The hero and those with them (followers, the marching army and the adventure
// companion) leave the detailed map together and move as one marker along a way over the map's cells (worldMap.ts) at the
// pace of the slowest, slower over hills, woods and marsh, never over the sea; at the end, or where they halt, they stand
// on the detailed map again. On the road:
//  - the hero has `dead` set like a fallen one (downed.ts), so everything that leaves a fallen hero alone leaves them alone,
//    and `onRoad` tells the two apart; they see the country they pass;
//  - the soldiers are off the map (onRoad.ts): they draw wages and eat from the army's pack as when away from home;
//  - nothing wakes along the way (a chunk is kept awake by a living hero or unit only).
// A journey is saved. It belongs to the hero's profile: a player who drops out finds it again, and it ends only with them there.
import { PLAYER_SPEED, TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { MAP_CELL_TILES, type HostRoute, type Land } from "@colony/shared/campaign";
import { GAME_DAY_TICKS } from "./constants.js";
import type { Colonist, Mob, Player } from "./types.js";
import { colonists, heroProfiles, mobs, players, sites, state } from "./state.js";
import { journeys, roadPosition, type Journey, type RoadPoint } from "./onRoad.js";
import { campaignRegions, landCells, regionAt } from "./worldMap.js";
import { heroProfileOf } from "./heroes.js";
import { heroSpeedMult } from "./herolife.js";
import { isMounted } from "./animals.js";
import { isWalkableTile } from "./pathfinding.js";
import { inBounds } from "./tiles.js";
import { nearSiteGrounds } from "./sites.js";
import { leaveOrderGroup } from "./orders.js";
import { unitStats } from "./units.js";
import { sendEvent } from "./construction.js";

// How much longer a tile of each land takes than open country. The sea is no way at all; a lake is gone round where it can be.
const LAND_COST: Record<Land, number> = { plains: 1, forest: 1.25, hills: 1.5, marsh: 1.8, lake: 4, sea: Infinity };
// Riders on the road, against a hero on foot.
const MOUNTED_PACE = 1.6;
// Who comes along: those within this of the hero. An enemy nearer than FOE_TILES keeps the host where it is.
const GATHER_TILES = 60;
const FOE_TILES = 12;
const tilesFrom = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;

const withHero = (p: Player) => [...colonists.values()].filter((c) => c.hp > 0 && !c.ghost && (c.follow === p.profileKey || c.marchWith === p.profileKey));
// Pixels a second: the slowest of the host.
function paceOf(p: Player, units: Colonist[]): number {
  const hero = PLAYER_SPEED * heroProfileOf(p).stats.moveSpeedMult * heroSpeedMult(p) * (isMounted(p) ? MOUNTED_PACE : 1);
  return Math.max(20, units.reduce((v, c) => Math.min(v, unitStats(c).speed), hero));
}

// The cheapest way over the cells from one tile to another (Dijkstra, eight ways), or null when the sea lies between.
export function planRoute(from: { x: number; y: number }, to: { x: number; y: number }, pace: number): RoadPoint[] | null {
  const { land, columns } = landCells(), rows = land.length / columns, n = land.length;
  const cell = (p: { x: number; y: number }) => Math.min(rows - 1, Math.floor(p.y / MAP_CELL_TILES)) * columns + Math.min(columns - 1, Math.floor(p.x / MAP_CELL_TILES));
  const start = cell(from), goal = cell(to), cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const ticks = (tiles: number, factor: number) => ((tiles * TILE_SIZE) / pace) * TICK_RATE * factor;
  if (start !== goal) {
    // Leaving a cell or reaching the goal is always possible, whatever its land (a town on the shore).
    const factor = (i: number) => { const f = LAND_COST[land[i]]; return f === Infinity && (i === start || i === goal) ? LAND_COST.lake : f; };
    const open: number[] = [start], done = new Uint8Array(n);
    cost[start] = 0;
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[k]]) k = i;
      const at = open.splice(k, 1)[0];
      if (done[at]) continue;
      done[at] = 1;
      if (at === goal) break;
      const cx = at % columns, cy = Math.floor(at / columns);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy, i = y * columns + x;
        if ((!dx && !dy) || x < 0 || y < 0 || x >= columns || y >= rows || done[i]) continue;
        const c = cost[at] + (Math.hypot(dx, dy) * (factor(at) + factor(i))) / 2;
        if (c < cost[i]) { cost[i] = c; prev[i] = at; open.push(i); }
      }
    }
    if (prev[goal] < 0) return null;
  }
  const cells: number[] = [];
  for (let i = goal; i >= 0 && i !== start; i = prev[i]) cells.unshift(i);
  cells.pop();
  const stops = [from, ...cells.map((i) => ({ x: ((i % columns) + 0.5) * MAP_CELL_TILES, y: (Math.floor(i / columns) + 0.5) * MAP_CELL_TILES })), to];
  const path: RoadPoint[] = [];
  let t = 0;
  stops.forEach((s, i) => {
    if (i) {
      const f = [stops[i - 1], s].reduce((v, q) => v + Math.min(LAND_COST.lake, LAND_COST[land[cell(q)]]), 0) / 2;
      t += ticks(Math.hypot(s.x - stops[i - 1].x, s.y - stops[i - 1].y), f);
    }
    path.push({ x: s.x, y: s.y, t: Math.round(t) });
  });
  return path;
}

// Open ground for `n` people round a tile: the walkable tiles joined to the nearest good one, outwards from it.
function campGround(tx: number, ty: number, n: number): { x: number; y: number }[] | null {
  const want = Math.max(40, n + 10), key = (x: number, y: number) => y * state.WORLD_TILES_X + x, tried = new Set<number>();
  for (let r = 0; r <= 96; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
      const x = Math.floor(tx) + dx, y = Math.floor(ty) + dy;
      if (!inBounds(x, y) || tried.has(key(x, y)) || !isWalkableTile(x, y) || nearSiteGrounds(x, y, 4)) continue;
      const out = [{ x, y }], seen = new Set([key(x, y)]);
      for (let i = 0; i < out.length && out.length < want; i++) {
        for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const q = { x: out[i].x + ax, y: out[i].y + ay };
          if (seen.has(key(q.x, q.y)) || !inBounds(q.x, q.y) || !isWalkableTile(q.x, q.y)) continue;
          seen.add(key(q.x, q.y));
          out.push(q);
        }
      }
      if (out.length >= want) return out;
      for (const q of out) tried.add(key(q.x, q.y));
    }
  }
  return null;
}

// The way for this hero to a region (its middle), or to a place on the map.
function routeTo(p: Player, to: unknown): { route: RoadPoint[]; region: number; name: string } | string {
  const { x: rx, y: ry } = to && typeof to === "object" ? (to as { x: number; y: number }) : { x: NaN, y: NaN };
  const region = typeof to === "number" ? campaignRegions()[to] : Number.isInteger(rx) && Number.isInteger(ry) && inBounds(rx, ry) ? regionAt(rx, ry) : undefined;
  if (!region) return "There is no such place";
  const aim = typeof to === "number" ? { x: Math.floor((region.x0 + region.x1) / 2), y: Math.floor((region.y0 + region.y1) / 2) } : { x: rx, y: ry };
  const ground = campGround(aim.x, aim.y, 1)?.[0];
  if (!ground) return `Nobody can make camp in ${region.name}`;
  const route = planRoute({ x: p.x / TILE_SIZE, y: p.y / TILE_SIZE }, ground, paceOf(p, journeys.get(p.profileKey)?.units ?? withHero(p)));
  return route ? { route, region: region.id, name: region.name } : `There is no way to ${region.name} by land`;
}
// Why the host can't set out now, or "".
function held(p: Player): string {
  if (p.dead && !p.onRoad) return "You are in no state to travel";
  if (p.interior) return "Step outside first";
  if (!p.onRoad && [...mobs.values()].some((m) => m.hp > 0 && !m.passive && !m.visitor && !m.creativeNeutral && m.tactic !== "rout" && tilesFrom(m, p) <= FOE_TILES && isFoe(m))) return "Enemies are too near to set out";
  return "";
}
// A town's own people going about their day are no enemies.
const isFoe = (m: Mob) => m.groupId !== null || !m.siteId || sites.get(m.siteId)?.faction !== "human";

const view = (route: RoadPoint[], from: number, region: number, name: string): HostRoute => {
  const left = Math.max(0, route[route.length - 1].t - from);
  return { region, name, path: route.map((q) => [Math.round(q.x), Math.round(q.y)]), seconds: Math.ceil(left / TICK_RATE), hours: Math.round((left / GAME_DAY_TICKS) * 240) / 10 };
};
// For the `worldMap` message: the journey under way, and the way to `to` if it was asked for.
export function travelView(p: Player, to?: unknown): { journey?: HostRoute; plan?: HostRoute & { blocked?: string } } {
  const j = journeys.get(p.profileKey), out: ReturnType<typeof travelView> = {};
  if (j) out.journey = view(j.path, state.cycleTick - j.start, j.region, j.name);
  if (to !== undefined) {
    const r = routeTo(p, to), why = held(p);
    out.plan = typeof r === "string" ? { region: -1, name: "", path: [], seconds: 0, hours: 0, blocked: r } : { ...view(r.route, 0, r.region, r.name), ...(why ? { blocked: why } : {}) };
  }
  return out;
}

export function handleHostTravel(p: Player, to: unknown) {
  const j = journeys.get(p.profileKey);
  if (to === null) { if (j) arrive(p, j, true); return; }
  const why = held(p), r = why || routeTo(p, to);
  if (typeof r === "string") return sendEvent(p, "build", r);
  if (j) {
    // Turned on the way.
    Object.assign(j, { path: r.route, start: state.cycleTick, region: r.region, name: r.name });
    return sendEvent(p, "build", `Your host turns for ${r.name}`);
  }
  const all = withHero(p), units = all.filter((c) => tilesFrom(c, p) <= GATHER_TILES), left = all.length - units.length;
  for (const c of all) {
    leaveOrderGroup(c.id);
    c.targetMobId = null;
    c.path = [];
    // Too far off to come along: they stay where they are.
    if (!units.includes(c)) { delete c.marchWith; delete c.follow; c.state = "idle"; continue; }
    colonists.delete(c.id);
    c.state = "idle";
  }
  journeys.set(p.profileKey, { key: p.profileKey, clan: p.clan ?? 0, units, start: state.cycleTick, path: r.route, region: r.region, name: r.name });
  setOut(p);
  sendEvent(p, "build", `You set out for ${r.name}${units.length ? ` with ${units.length} ${units.length === 1 ? "other" : "others"}` : ""}${left ? `. ${left} too far away ${left === 1 ? "stays" : "stay"} behind` : ""}`);
}
function setOut(p: Player) {
  p.onRoad = true;
  p.dead = true;
  p.interior = undefined;
  p.moveSpeed = 0;
  p.input = { dx: 0, dy: 0 };
}

function arrive(p: Player, j: Journey, halt = false) {
  const at = roadPosition(j, state.cycleTick), end = halt ? at : j.path[j.path.length - 1];
  const units = j.units.filter((c) => c.hp > 0), ground = campGround(end.x, end.y, units.length);
  if (!ground) return halt ? sendEvent(p, "build", "There is nowhere to halt here") : undefined;
  journeys.delete(j.key);
  const put = (c: { x: number; y: number }, i: number) => { c.x = (ground[i].x + 0.5) * TILE_SIZE; c.y = (ground[i].y + 0.5) * TILE_SIZE; };
  for (const q of players.values()) if (q.profileKey === j.key && q.onRoad) { q.onRoad = undefined; q.dead = false; put(q, 0); }
  units.forEach((c, i) => {
    put(c, Math.min(ground.length - 1, i + 2));
    c.path = [];
    c.targetMobId = null;
    c.state = "idle";
    colonists.set(c.id, c);
  });
  const friend = heroProfiles.get(j.key)?.companion;
  if (friend && friend.injuredUntil === undefined && friend.command !== "hold") put(friend.actor, 1);
  sendEvent(p, "build", halt ? `Your host halts in ${regionAt(ground[0].x, ground[0].y).name}` : `Your host arrives in ${j.name}`);
}

// Every tick (sim.ts): heroes with a journey are on the road (also after a load or a dropped line); once a second they move on.
export function stepHostTravel() {
  if (!journeys.size) return;
  for (const j of journeys.values()) {
    const mine = [...players.values()].filter((p) => p.profileKey === j.key);
    for (const p of mine) if (!p.onRoad) setOut(p);
    if (state.cycleTick % TICK_RATE !== 0) continue;
    const at = roadPosition(j, state.cycleTick), px = { x: at.x * TILE_SIZE, y: at.y * TILE_SIZE };
    for (const who of [...mine, ...j.units]) Object.assign(who, px);
    if (mine.length && state.cycleTick - j.start >= j.path[j.path.length - 1].t) arrive(mine[0], j);
  }
}
