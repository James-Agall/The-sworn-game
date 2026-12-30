// captives.ts: prisoners outside a cell. Taken after a won fight they walk bound behind the hero who took them. Near home a
// guard (any soldier free to go) comes for them and leads them to a Prison with a cell free, else to the Town Hall, where
// they stand bound until there is one. With no guard to send, the hero hands them over at the door. Who they are and where
// they belong is saved (prisonStore.ts Held); paths and guards are worked out afresh. Tuning in shared/src/prison.ts.
import { PLAYER_SPEED, TICK_RATE, TILE_SIZE, type BoundView, type MobKind } from "@colony/shared/protocol";
import { MARCH } from "@colony/shared/prison";
import { clans, colonists, commandedTargets, orderGroupOfUnit, players, state, type Clan } from "./state.js";
import { clanTownCenters, withClan } from "./clans.js";
import { advanceAlongPath, findPath, isWalkableTile } from "./pathfinding.js";
import { tileOfPixel } from "./tiles.js";
import { broadcastEvent } from "./net.js";
import { isSoldierKind } from "./unitKinds.js";
import { escortHooks, freeCells, heldBy, holdNew, prisonTiles, type Held } from "./prisonStore.js";
import type { Colonist, Player, TileCoord } from "./types.js";

type XY = { x: number; y: number };
const centre = (t: TileCoord): XY => ({ x: (t.x + 0.5) * TILE_SIZE, y: (t.y + 0.5) * TILE_SIZE });
const far = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;

// The beaten enemies fall in behind `p`, from where they lay.
export function takeAlong(clan: Clan, p: { id: string }, taken: { kind: MobKind; x: number; y: number }[], at: "hero" | "troop" = "hero"): Held[] {
  return taken.map((t) => Object.assign(holdNew(clan, t.kind), { at, by: p.id, x: t.x, y: t.y }));
}
export const withHero = (clan: Clan) => heldBy(clan).filter((h) => h.at === "hero");

// ---- behind the hero ----
const trails = new WeakMap<XY, XY[]>();
function trailOf(p: XY): XY[] {
  let t = trails.get(p);
  const last = t?.at(-1);
  if (!t || !last || far(last, p) > 2) trails.set(p, (t = [{ x: p.x, y: p.y }]));
  else if (far(last, p) >= 0.4) {
    t.push({ x: p.x, y: p.y });
    if (t.length > 400) t.shift();
  }
  return t;
}
// The spot `tiles` back along the way the hero came.
export function trailBehind(p: XY, tiles: number): XY {
  const t = trailOf(p);
  let at: XY = p, left = tiles;
  for (let i = t.length - 1; i >= 0; i--) {
    const d = far(at, t[i]);
    if (d >= left) return { x: at.x + ((t[i].x - at.x) * left) / d, y: at.y + ((t[i].y - at.y) * left) / d };
    left -= d;
    at = t[i];
  }
  return at;
}
export function stepTo(h: Partial<XY>, to: XY, dt: number, speed = PLAYER_SPEED * MARCH.KEEP_UP) {
  const d = Math.hypot(to.x - h.x!, to.y - h.y!), step = speed * dt;
  if (d <= step || d > MARCH.LOST_TILES * TILE_SIZE) Object.assign(h, to);
  else { h.x! += ((to.x - h.x!) / d) * step; h.y! += ((to.y - h.y!) / d) * step; }
}

// ---- to where they are kept ----
type Goal = { at?: "hall"; door: TileCoord };
const townHall = (from: XY) => clanTownCenters().map((tc) => ({ tc, d: far(from, centre(tc)) })).sort((a, b) => a.d - b.d)[0];
// Standing places before the Town Hall, row by row.
function hallSpot(tc: TileCoord, i: number): TileCoord {
  let n = 0;
  for (let y = 2; y < 12; y++) for (const x of [1, 2, 3, 4, -1, -2, -3, -4]) if (isWalkableTile(tc.x + x, tc.y + y) && n++ === i) return { x: tc.x + x, y: tc.y + y };
  return { x: tc.x, y: tc.y + 1 };
}
// Walkable ground beside a building's tiles.
function doorOf(tiles: number[]): TileCoord | undefined {
  for (const i of tiles) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (isWalkableTile(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  }
}
function goalFor(clan: Clan, from: XY): Goal | undefined {
  const cell = freeCells(clan) > 0 ? doorOf(prisonTiles(clan.id)) : undefined;
  if (cell) return { door: cell };
  const hall = townHall(from);
  return hall && { at: "hall", door: hallSpot(hall.tc, heldBy(clan).filter((h) => h.at === "hall").length) };
}
const paths = new WeakMap<Held, { path: TileCoord[]; to: string }>();
// Sends one on their way; where they belong is settled now, so a cell is never promised twice.
function send(h: Held, g: Goal) {
  if (g.at) h.at = g.at;
  else delete h.at;
  delete h.by;
  paths.delete(h);
}
// Walks `h` to `door`; true once there (or when there is no way on foot).
function walk(h: Held, door: TileCoord, dt: number): boolean {
  const body = h as Held & XY, to = `${door.x},${door.y}`;
  if (far(body, centre(door)) < 0.2) return true;
  let w = paths.get(h);
  if (!w || w.to !== to || !w.path.length) {
    const path = findPath(tileOfPixel(body.x, body.y), door);
    if (!path) return true;
    paths.set(h, (w = { path: path.length ? path : [door], to }));
  }
  const mover = { x: body.x, y: body.y, path: w.path };
  advanceAlongPath(mover, dt, MARCH.SPEED);
  body.x = mover.x; body.y = mover.y; w.path = mover.path;
  return false;
}

// ---- the guard ----
interface Escort { clan: number; from: "hero" | "hall"; until: number; lead?: TileCoord; was?: XY }
const escorts = new Map<string, Escort>();
const retryAt = new Map<string, number>();
const free = (c: Colonist, clan: number) => (c.clan ?? 0) === clan && isSoldierKind(c.kind) && c.hp > 0 && !c.follow && !c.training && !c.callUp && !c.levyOf && !c.knockedOut && !c.targetMobId
  && !commandedTargets.has(c.id) && !orderGroupOfUnit.has(c.id) && !escorts.has(c.id);
function guardNear(clan: number, at: XY): Colonist | undefined {
  let best: Colonist | undefined, bestD = MARCH.GUARD_TILES;
  for (const c of colonists.values()) if (free(c, clan)) { const d = far(c, at); if (d < bestD) { best = c; bestD = d; } }
  return best;
}
const waiting = (clan: Clan, from: Escort["from"]) => heldBy(clan).filter((h) => h.at === from && h.x !== undefined);
// Everyone of a group goes where there is room for them; the first door is the guard's.
export function handOver(clan: Clan, group: Held[]): TileCoord | undefined {
  let lead: TileCoord | undefined, jailed = 0, halled = 0;
  for (const h of group) {
    const g = goalFor(clan, h as XY);
    if (!g || (g.at === "hall" && h.at === "hall")) continue;
    send(h, g);
    lead ??= g.door;
    if (g.at) halled++; else jailed++;
  }
  const say = (n: number, where: string) => n && broadcastEvent("build", `${n} prisoner${n === 1 ? " is" : "s are"} led to ${where}`);
  say(jailed, "the Prison");
  say(halled, "the Town Hall: a Prison with a free cell would take them in");
  return lead;
}
// units.ts: a soldier on this duty; true while it is on it. A fight comes first (not asked then).
function escortStep(c: Colonist, dt: number, speed: number): boolean {
  const e = escorts.get(c.id);
  if (!e) return false;
  const clan = clans.find((k) => k.id === e.clan), group = clan && !e.lead ? waiting(clan, e.from) : [];
  const done = () => { escorts.delete(c.id); c.path = []; return false; };
  if (!clan || state.cycleTick > e.until || c.follow || (!e.lead && !group.length)) return done();
  if (!e.lead) {
    const at = group[0] as XY;
    if (far(c, at) <= MARCH.FETCH_TILES) {
      e.lead = withClan(clan, () => handOver(clan, group));
      retryAt.delete(`${clan.id}:${e.from}`);
      c.path = [];
      return e.lead ? true : done();
    }
    if (!c.path.length || state.cycleTick % TICK_RATE === 0) c.path = findPath(tileOfPixel(c.x, c.y), tileOfPixel(at.x, at.y)) ?? [];
  } else {
    if (far(c, centre(e.lead)) < 1.2) return done();
    if (!c.path.length) c.path = findPath(tileOfPixel(c.x, c.y), e.lead) ?? [];
  }
  if (!c.path.length) return e.lead ? done() : true;
  // No headway (somebody stands on the next tile of the way): on to the one after it.
  if (state.cycleTick % 8 === 0) {
    if (e.was && far(e.was, c) < 0.1 && c.path.length > 1) c.path.shift();
    e.was = { x: c.x, y: c.y };
  }
  // Leading, the guard keeps the prisoners' pace.
  advanceAlongPath(c, dt, e.lead ? Math.min(speed, MARCH.SPEED) : speed);
  c.state = "patrolling";
  return true;
}
escortHooks.step = escortStep;

// Every tick (sim.ts).
export function updateCaptives(dt: number) {
  for (const [id] of escorts) if (!colonists.has(id)) escorts.delete(id);
  for (const clan of clans) {
    const all = heldBy(clan);
    if (!all.length) continue;
    withClan(clan, () => {
      const place = new Map<string, number>();
      let hall = 0;
      for (const h of [...all]) {
        if (h.at === "hero") {
          const p = players.get(h.by ?? "") ?? [...players.values()].find((q) => (q.clan ?? 0) === clan.id);
          if (!p) continue;
          h.x ??= p.x; h.y ??= p.y;
          const i = place.get(p.id) ?? 0;
          place.set(p.id, i + 1);
          // They wait where they are while the hero is indoors or down.
          if (!p.interior && !p.dead) stepTo(h, trailBehind(p, MARCH.FIRST_TILES + i * MARCH.GAP_TILES), dt);
        } else if (h.at === "hall") {
          const tc = townHall(h.x === undefined ? { x: 0, y: 0 } : (h as XY))?.tc;
          if (!tc) continue;
          const spot = hallSpot(tc, hall++);
          if (h.x === undefined || walk(h, spot, dt)) Object.assign(h, centre(spot));
        } else if (h.x !== undefined) {
          const door = doorOf(prisonTiles(clan.id));
          if (door && walk(h, door, dt)) { delete h.x; delete h.y; }
        }
      }
      if (state.cycleTick % TICK_RATE !== 0) return;
      for (const from of ["hero", "hall"] as const) {
        const group = waiting(clan, from), key = `${clan.id}:${from}`;
        if (!group.length || (from === "hall" && !freeCells(clan)) || [...escorts.values()].some((e) => e.clan === clan.id && e.from === from && !e.lead)) continue;
        const at = group[0] as XY, home = townHall(at);
        if (!home || home.d > MARCH.HOME_TILES) continue;
        // (One that could not get to them: a while before the next is sent.)
        const guard = state.cycleTick < (retryAt.get(key) ?? 0) ? undefined : guardNear(clan.id, at);
        if (guard) {
          guard.path = [];
          escorts.set(guard.id, { clan: clan.id, from, until: state.cycleTick + MARCH.GIVE_UP_S * TICK_RATE });
          retryAt.set(key, state.cycleTick + MARCH.GIVE_UP_S * TICK_RATE);
        } else if (from === "hall" || home.d <= MARCH.DOOR_TILES || far(at, centre(goalFor(clan, at)!.door)) <= MARCH.DOOR_TILES) handOver(clan, group);
      }
    });
  }
}

// The snapshot's `bound`: everyone who can be seen, drawn as what they are (client unitSprites.ts).
export function boundForSnapshot(): BoundView[] {
  const out: BoundView[] = [];
  for (const clan of clans) for (const h of heldBy(clan)) {
    if (h.x === undefined || h.y === undefined) continue;
    const p = h.at === "hero" ? players.get(h.by ?? "") : undefined;
    // Out of sight in the boat's hold.
    if (p && escortHooks.afloat(p)) continue;
    out.push([`bound${clan.id}-${h.id}`, h.kind, Math.round(h.x), Math.round(h.y), p?.id ?? (h.at === "troop" ? h.by : undefined)]);
  }
  return out;
}
