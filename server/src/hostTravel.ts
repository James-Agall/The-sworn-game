// Q4b.2 the host travels on the world map. The hero and those with them (followers, the marching army and the adventure
// companion) leave the detailed map together and move as one marker along a way over the map's cells (worldMap.ts) at the
// pace of the slowest, slower over hills, woods and marsh, never over the sea; at the end, or where they halt, they stand
// on the detailed map again. On the road:
//  - the hero has `dead` set like a fallen one (downed.ts), so everything that leaves a fallen hero alone leaves them alone,
//    and `onRoad` tells the two apart; they see the country they pass;
//  - the soldiers are off the map (onRoad.ts): they draw wages and eat from the army's pack as when away from home;
//  - nothing wakes along the way (a chunk is kept awake by a living hero or unit only).
// Q4b.3: a host can go to fight a camp, a hostile town or a band it has seen (a band is followed as it moves), and a band or
// raid that is a match for it bars the road; either way the host is set down there, facing the foe, and the army attacks.
// A journey is saved. It belongs to the hero's profile: a player who drops out finds it again, and it ends only with them there.
import { boatOfHero, type Boat } from "./boats.js";
import { atSea, freeShips, journeyShips, landShips, moveShips, planVoyage, takeShips } from "./seaVoyage.js";
import { ROAD_SLOW, SEA_WORTH } from "./constants.js";
import { roadsNow } from "./today.js";
import { PLAYER_SPEED, TICK_RATE, TILE_SIZE, isGateTile, type ArmyOrder } from "@colony/shared/protocol";
import { MAP_CELL_TILES, type HostRoute, type Land } from "@colony/shared/campaign";
import { GAME_DAY_TICKS } from "./constants.js";
import type { Colonist, Mob, Player, SiteState } from "./types.js";
import { colonists, hearths, heroProfiles, mobs, orderGroupOfUnit, players, sites, state } from "./state.js";
import { journeys, roadPosition, type Journey, type RoadPoint, repace } from "./onRoad.js";
import { campaignRegions, landCells, regionAt } from "./worldMap.js";
import { heroProfileOf } from "./heroes.js";
import { heroSpeedMult } from "./herolife.js";
import { isMounted } from "./animals.js";
import { findPath, isWalkableTile } from "./pathfinding.js";
import { inBounds } from "./tiles.js";
import { nearSiteGrounds } from "./sites.js";
import { isCommandable, issueCompanies, leaveOrderGroup } from "./orders.js";
import { abstractRaids } from "./abstract.js";
import { warbandName, warbandSize, warbandStands, warbandTile, warbands } from "./warbands.js";
import { tierOf } from "./diplomacy.js";
import { attackObjectiveAt, hearthApproachTile, hostileStructureAt, nearestHostileStructure } from "./hearths.js";
import { unitStats } from "./units.js";
import { isAway, loadPace, packForRoad } from "./armyUpkeep.js";
import { clanById, withClan } from "./clans.js";
import { isSoldierKind } from "./unitKinds.js";
import { sendEvent } from "./construction.js";

// How much longer a tile of each land takes than open country. The sea is no way at all; a lake is gone round where it can be.
const LAND_COST: Record<Land, number> = { plains: 1, forest: 1.25, hills: 1.5, marsh: 1.8, lake: 4, sea: Infinity };
// Riders on the road, against a hero on foot.
const MOUNTED_PACE = 1.6;
// Who comes along: those within this of the hero. An enemy nearer than FOE_TILES keeps the host where it is.
const GATHER_TILES = 60;
const FOE_TILES = 12;
// On the road: a band is seen within SPOT_TILES; within MEET_TILES the host's prey is caught, or a band of at least
// BAR_SHARE of the host's number stops it. The two sides then stand BATTLE_TILES apart.
const SPOT_TILES = 40;
const MEET_TILES = 10;
const BAR_SHARE = 0.5;
const BATTLE_TILES = 14;
const tilesFrom = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;

const withHero = (p: Player) => [...colonists.values()].filter((c) => c.hp > 0 && !c.ghost && (c.follow === p.profileKey || c.marchWith === p.profileKey));
const roadSlow = () => ROAD_SLOW[roadsNow()].host;
// Pixels a second: the slowest of the host.
function paceOf(p: Player, units: Colonist[]): number {
  const hero = PLAYER_SPEED * heroProfileOf(p).stats.moveSpeedMult * heroSpeedMult(p) * (isMounted(p) ? MOUNTED_PACE : 1);
  // Q4b.5: an overloaded host is slower; Q4b.11: so is one in mud, snow or winter.
  return Math.max(20, units.reduce((v, c) => Math.min(v, unitStats(c).speed), hero)) * loadPace(units.filter((c) => isSoldierKind(c.kind)).length, clanById(p.clan ?? 0)) / roadSlow();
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

// Open ground for `n` people round a tile: the walkable tiles joined to the nearest good one, outwards from it. `reach`:
// only ground among these tiles.
function campGround(tx: number, ty: number, n: number, reach?: Set<number>): { x: number; y: number }[] | null {
  const want = Math.max(40, n + 10), key = (x: number, y: number) => y * state.WORLD_TILES_X + x, tried = new Set<number>();
  for (let r = 0; r <= 96; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
      const x = Math.floor(tx) + dx, y = Math.floor(ty) + dy;
      if (!inBounds(x, y) || tried.has(key(x, y)) || (reach && !reach.has(key(x, y))) || !isWalkableTile(x, y) || nearSiteGrounds(x, y, 4)) continue;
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

// The hero has the helm out on the water: that boat, and those beside it with soldiers of the host.
function shipsUnder(p: Player): Boat[] {
  const lead = boatOfHero(p);
  if (!lead) return [];
  const host = new Set(withHero(p).map((c) => c.id));
  return [lead, ...(clanById(p.clan ?? 0).progress.boats ?? []).filter((b) => b !== lead && !b.pilot && Math.hypot(b.x - lead.x, b.y - lead.y) < 12 && b.aboard?.length && b.aboard.every((id) => host.has(id)))];
}
interface Way { route: RoadPoint[]; region: number; name: string; ships?: string[]; port?: string }
// The way for this hero to a region (its middle), or to a place on the map.
function routeTo(p: Player, to: unknown): Way | string {
  const { x: rx, y: ry } = to && typeof to === "object" ? (to as { x: number; y: number }) : { x: NaN, y: NaN };
  const region = typeof to === "number" ? campaignRegions()[to] : Number.isInteger(rx) && Number.isInteger(ry) && inBounds(rx, ry) ? regionAt(rx, ry) : undefined;
  if (!region) return "There is no such place";
  const aim = typeof to === "number" ? { x: Math.floor((region.x0 + region.x1) / 2), y: Math.floor((region.y0 + region.y1) / 2) } : { x: rx, y: ry };
  const ground = campGround(aim.x, aim.y, 1)?.[0];
  if (!ground) return `Nobody can make camp in ${region.name}`;
  const j = journeys.get(p.profileKey);
  if (j) landShips(j, state.cycleTick);
  const units = j?.units ?? withHero(p), pace = paceOf(p, units), from = { x: p.x / TILE_SIZE, y: p.y / TILE_SIZE };
  // Q4c.6: out at sea only the ships it is on take it anywhere; on land, by ships that lie near where that is much quicker.
  // Q4c.7: so too when hero and host stand on their ships already (after a fight, or taken aboard at the helm).
  const own = j ? [] : shipsUnder(p), afloat = own.length > 0 || (!!j && atSea(j, state.cycleTick)), route = afloat ? null : planRoute(from, ground, pace), end = { region: region.id, name: region.name };
  const sail = withClan(clanById(p.clan ?? 0), () => planVoyage(from, ground, 1 + units.length, (a, b) => planRoute(a, b, pace), afloat ? (j ? journeyShips(j) : own) : undefined));
  if (sail && (!route || sail.path[sail.path.length - 1].t < route[route.length - 1].t * SEA_WORTH)) return { route: sail.path, ships: sail.ships, port: sail.name, ...end };
  return route ? { route, ...end } : `There is no way to ${region.name} ${afloat ? "from here by ship" : "by land, and no ships of yours near by with room for all"}`;
}
// Why the host can't set out now, or "".
export function held(p: Player): string {
  if (p.dead && !p.onRoad) return "You are in no state to travel";
  if (p.interior) return "Step outside first";
  if (!p.onRoad && [...mobs.values()].some((m) => m.hp > 0 && !m.passive && !m.visitor && !m.creativeNeutral && m.tactic !== "rout" && tilesFrom(m, p) <= FOE_TILES && isFoe(m))) return "Enemies are too near to set out";
  return "";
}
// A town's own people going about their day are no enemies.
const isFoe = (m: Mob) => m.groupId !== null || !m.siteId || sites.get(m.siteId)?.faction !== "human";

const view = (route: RoadPoint[], from: number, region: number, name: string, ship?: string): HostRoute => {
  const left = Math.max(0, route[route.length - 1].t - from);
  return { region, name, path: route.map((q) => [Math.round(q.x), Math.round(q.y)]), seconds: Math.ceil(left / TICK_RATE), hours: Math.round((left / GAME_DAY_TICKS) * 240) / 10, ...(ship ? { ship } : {}) };
};
// For the `worldMap` message: the journey under way, and the way to `to` if it was asked for.
export function travelView(p: Player, to?: unknown): { journey?: HostRoute; plan?: HostRoute & { blocked?: string } } {
  const j = journeys.get(p.profileKey), out: ReturnType<typeof travelView> = {};
  if (j) out.journey = view(j.path, state.cycleTick - j.start, j.region, j.name);
  if (to !== undefined) {
    const r = routeTo(p, to), why = held(p);
    out.plan = typeof r === "string" ? { region: -1, name: "", path: [], seconds: 0, hours: 0, blocked: r } : { ...view(r.route, 0, r.region, r.name, r.port), ...(why ? { blocked: why } : {}) };
  }
  return out;
}

// Where a camp or town is won: its hearth while that stands, else its keep.
function heartOf(s: SiteState) { const h = hearths.get(s.id); return h && !h.destroyed ? { x: h.x, y: h.y } : { x: s.keepX, y: s.keepY }; }
// The foe `id` names, if this hero may march on it: a camp or hostile town the clan has sighted, or a band seen on the march.
function foeOf(p: Player, id: unknown): { name: string; at: () => { x: number; y: number } | undefined } | undefined {
  if (typeof id !== "string") return undefined;
  const s = sites.get(id), w = warbands.get(id);
  if (s) return s.sighted && !s.cleared && !s.captured && (s.faction !== "human" || tierOf(p.clan ?? 0, s) === "hostile") ? { name: s.name, at: () => heartOf(s) } : undefined;
  return w?.sighted && !w.fromSite ? { name: `the ${warbandName(w).toLowerCase()}`, at: () => (warbands.has(id) ? warbandTile(w) : undefined) } : undefined;
}

export function handleHostTravel(p: Player, to: unknown, attack?: unknown) {
  const j = journeys.get(p.profileKey);
  if (to === null) { if (j) arrive(p, j, true); return; }
  const foe = attack === undefined ? undefined : foeOf(p, attack), at = foe?.at();
  if (attack !== undefined && !at) return sendEvent(p, "build", "There is nobody there you can attack");
  const why = held(p);
  // From home the wagons are loaded before the host leaves (armyUpkeep.ts).
  if (!why && !j && !isAway({ x: p.x, y: p.y, clan: p.clan } as Colonist)) withClan(clanById(p.clan ?? 0), () => packForRoad(withHero(p).filter((c) => isSoldierKind(c.kind))));
  const r = why || routeTo(p, at ?? to);
  if (typeof r === "string") return sendEvent(p, "build", r);
  if (foe) r.name = foe.name;
  const bound = foe ? `to attack ${foe.name}` : `for ${r.name}`;
  if (j) {
    // Turned on the way.
    freeShips(j);
    Object.assign(j, { path: r.route, slow: roadSlow(), start: state.cycleTick, region: r.region, name: r.name, attack: foe && String(attack), ships: r.ships });
    takeShips(j);
    return sendEvent(p, "build", `Your host turns ${bound}`);
  }
  const all = withHero(p), units = all.filter((c) => tilesFrom(c, p) <= GATHER_TILES), left = all.length - units.length;
  for (const c of all) {
    leaveOrderGroup(c.id);
    c.targetMobId = null;
    c.path = [];
    // Too far off to come along: they stay where they are.
    if (!units.includes(c)) { delete c.marchWith; delete c.follow; c.state = "idle"; continue; }
    colonists.delete(c.id);
    delete c.aboard;
    c.state = "idle";
  }
  journeys.set(p.profileKey, { key: p.profileKey, clan: p.clan ?? 0, units, start: state.cycleTick, path: r.route, slow: roadSlow(), region: r.region, name: r.name, attack: foe && String(attack), ...(r.ships ? { ships: r.ships } : {}) });
  takeShips(journeys.get(p.profileKey)!);
  setOut(p);
  sendEvent(p, "build", `You set out ${bound}${r.port ? ` by ship to ${r.port}` : ""}${units.length ? ` with ${units.length} ${units.length === 1 ? "other" : "others"}` : ""}${left ? `. ${left} too far away ${left === 1 ? "stays" : "stay"} behind` : ""}`);
}
function setOut(p: Player) {
  p.onRoad = true;
  p.dead = true;
  p.interior = undefined;
  p.moveSpeed = 0;
  p.input = { dx: 0, dy: 0 };
}

function arrive(p: Player, j: Journey, halt = false, foe?: { x: number; y: number; name: string }) {
  const at = roadPosition(j, state.cycleTick), end = foe ? standOff(at, foe) : halt ? at : j.path[j.path.length - 1];
  const units = j.units.filter((c) => c.hp > 0), ground = (foe && campGround(end.x, end.y, units.length, groundTo(foe, end))) || campGround(end.x, end.y, units.length);
  if (!ground) return halt ? sendEvent(p, "build", "There is nowhere to halt here") : undefined;
  freeShips(j);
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
  if (foe) {
    p.battleAt = state.cycleTick;
    // The marching army goes at them; those who follow the hero fight beside the hero.
    const army = units.filter((c) => c.marchWith === j.key && !c.follow && isCommandable(c));
    const [first, ...then] = assault(ground[0], foe);
    issueCompanies(army, first, false);
    for (const g of new Set(army.map((c) => orderGroupOfUnit.get(c.id)))) g?.queue.push(...then);
    return sendEvent(p, "raid", `Battle: your host meets ${foe.name}`);
  }
  sendEvent(p, "build", halt ? `Your host halts in ${regionAt(ground[0].x, ground[0].y).name}` : `Your host arrives in ${j.name}`);
}

const siteRound = (q: { x: number; y: number }) => [...sites.values()].find((s) => q.x >= s.x0 && q.x <= s.x1 && q.y >= s.y0 && q.y <= s.y1);
// The gate of a hostile place nearest to `from` that still bars the way.
function gateOf(s: SiteState, from: { x: number; y: number }) {
  let best: { x: number; y: number; d: number } | undefined;
  for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) {
    const i = y * state.WORLD_TILES_X + x, d = Math.hypot(x - from.x, y - from.y);
    if (isGateTile(state.tiles[i]) && hostileStructureAt(i) && (!best || d < best.d)) best = { x, y, d };
  }
  return best;
}
// The army's orders: at a band by attack-move; into a camp or town to its hearth, first through its gate where no way in
// stands open.
function assault(from: { x: number; y: number }, foe: { x: number; y: number }): ArmyOrder[] {
  const heart = attackObjectiveAt(foe.x, foe.y), s = siteRound(foe);
  if (!heart || !s) return [{ kind: "attackMove", x: (foe.x + 0.5) * TILE_SIZE, y: (foe.y + 0.5) * TILE_SIZE }];
  const orders: ArmyOrder[] = [{ kind: "attackHearth", tileX: foe.x, tileY: foe.y }];
  const door = hearthApproachTile(heart, from.x * TILE_SIZE, from.y * TILE_SIZE);
  if (door && findPath(from, door)) return orders;
  const first = gateOf(s, from) ?? nearestHostileStructure(from.x * TILE_SIZE, from.y * TILE_SIZE, 60 * TILE_SIZE);
  return first ? [{ kind: "attackHearth", tileX: first.x, tileY: first.y }, ...orders] : orders;
}
// BATTLE_TILES from the foe, on the side the host comes from; before a walled place, out in front of its gate.
function standOff(from: { x: number; y: number }, foe: { x: number; y: number }) {
  const s = siteRound(foe), gate = s && gateOf(s, from), aim = gate ?? foe;
  const back = gate ? { x: s.keepX, y: s.keepY } : foe, out = gate ?? from;
  const dx = out.x - back.x, dy = out.y - back.y, d = Math.hypot(dx, dy) || 1;
  return { x: aim.x + (dx / d) * BATTLE_TILES, y: aim.y + (dy / d) * BATTLE_TILES };
}
// The ground within a short walk of the foe (of the open side of its gate), so that no river lies between the two hosts.
function groundTo(foe: { x: number; y: number }, end: { x: number; y: number }): Set<number> {
  const s = siteRound(foe), W = state.WORLD_TILES_X, out = new Set<number>();
  // From the foe's own tile, or walking in from the drawing-up spot: the first open tile outside its walls.
  let from: { x: number; y: number } | undefined;
  for (let r = 0; r <= BATTLE_TILES && !from; r++) {
    const f = r / BATTLE_TILES, q = s ? { x: Math.round(end.x + (foe.x - end.x) * (1 - f)), y: Math.round(end.y + (foe.y - end.y) * (1 - f)) } : { x: Math.round(foe.x + (end.x - foe.x) * f), y: Math.round(foe.y + (end.y - foe.y) * f) };
    if (inBounds(q.x, q.y) && isWalkableTile(q.x, q.y) && !(s && q.x >= s.x0 && q.x <= s.x1 && q.y >= s.y0 && q.y <= s.y1)) from = q;
  }
  if (!from) return out;
  let edge = [from];
  out.add(from.y * W + from.x);
  for (let step = 0; step < 3 * BATTLE_TILES; step++) {
    const next: typeof edge = [];
    for (const q of edge) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const x = q.x + dx, y = q.y + dy, k = y * W + x;
      if (!inBounds(x, y) || out.has(k) || !isWalkableTile(x, y)) continue;
      out.add(k);
      next.push({ x, y });
    }
    edge = next;
  }
  // Right on top of a band is no place to draw up.
  if (!s) for (const k of [...out]) if (Math.hypot((k % W) - foe.x, Math.floor(k / W) - foe.y) < BATTLE_TILES - 4) out.delete(k);
  return out;
}
// Once a second on the road: bands near by are seen, the prey is followed, and a meeting becomes a battle.
function meet(p: Player, j: Journey, at: { x: number; y: number }): boolean {
  const near = (q: { x: number; y: number }) => Math.hypot(q.x - at.x, q.y - at.y), host = 1 + j.units.length;
  // Who bars the road: bandits and greenskins on the march, and raiders on their way to the clan.
  const foes = [
    ...[...warbands.values()].map((w) => ({ id: w.id, ...warbandTile(w), n: warbandSize(w), name: `a ${warbandName(w).toLowerCase()} of ${warbandSize(w)}`, w })).filter((f) => !f.w.fromSite),
    ...[...abstractRaids.values()].filter((r) => r.clan === (p.clan ?? 0) && state.cycleTick >= r.aggroTick).map((r) => ({ id: r.id, x: r.x, y: r.y, n: r.kinds.length, name: `${r.kinds.length} raiders on their way to your town`, w: undefined })),
  ];
  // Raiders and broken-up bands already on the ground.
  const loose = [...mobs.values()].filter((m) => m.hp > 0 && !m.warbandId && !m.visitor && (m.groupId || (m.band && !m.passive)) && isFoe(m) && near({ x: m.x / TILE_SIZE, y: m.y / TILE_SIZE }) <= MEET_TILES);
  if (loose.length) foes.push({ id: "", x: Math.floor(loose[0].x / TILE_SIZE), y: Math.floor(loose[0].y / TILE_SIZE), n: loose.length, name: `${loose.length} raiders`, w: undefined });
  for (const f of foes) {
    const d = near(f);
    if (f.w && d <= SPOT_TILES && !f.w.sighted) { f.w.sighted = true; sendEvent(p, "raid", `Your scouts see ${f.name}`); }
    if (d <= MEET_TILES && (f.id === j.attack || f.n >= host * BAR_SHARE)) { arrive(p, j, false, f); if (f.w && !journeys.has(j.key)) warbandStands(f.w); return true; }
  }
  if (j.attack && !sites.has(j.attack)) {
    const w = warbands.get(j.attack);
    if (!w) { sendEvent(p, "build", `${j.name.replace(/^./, (c) => c.toUpperCase())} is gone`); arrive(p, j, true); return true; }
    const to = warbandTile(w), end = j.path[j.path.length - 1];
    if (Math.hypot(end.x - to.x, end.y - to.y) > MEET_TILES / 2) {
      // (By ship it keeps to its port, and looks again once ashore.)
      const route = j.path.some((q) => q.wet && q.t > state.cycleTick - j.start) ? null : planRoute(at, to, paceOf(p, j.units));
      if (route) Object.assign(j, { path: route, slow: roadSlow(), start: state.cycleTick, region: regionAt(to.x, to.y).id });
    }
  }
  return false;
}

// Every tick (sim.ts): heroes with a journey are on the road (also after a load or a dropped line); once a second they move on.
export function stepHostTravel() {
  if (!journeys.size) return;
  for (const j of journeys.values()) {
    const mine = [...players.values()].filter((p) => p.profileKey === j.key);
    for (const p of mine) if (!p.onRoad) setOut(p);
    if (state.cycleTick % TICK_RATE !== 0) continue;
    // Q4b.11: the weather turned on the way.
    repace(j, roadSlow(), state.cycleTick);
    const at = roadPosition(j, state.cycleTick), px = { x: at.x * TILE_SIZE, y: at.y * TILE_SIZE };
    for (const who of [...mine, ...j.units]) Object.assign(who, px);
    // Q4c.6: at sea the ships go with it, and nobody bars the way.
    const afloat = atSea(j, state.cycleTick);
    if (afloat) moveShips(j, at);
    else landShips(j, state.cycleTick);
    if (!mine.length || (!afloat && meet(mine[0], j, at))) continue;
    if (state.cycleTick - j.start < j.path[j.path.length - 1].t) continue;
    const s = j.attack ? sites.get(j.attack) : undefined;
    arrive(mine[0], j, false, s && !s.cleared && !s.captured ? { ...heartOf(s), name: s.name } : undefined);
  }
}
