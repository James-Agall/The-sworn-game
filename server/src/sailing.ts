// Q4c.3 boats on the water: where a hull may go, how the current helps or holds it, white water, a hero at the helm, and
// boats sent somewhere on their own. A boat keeps to deep water; only by a Dock or Shipyard may it come into the shallows.
import { BOATS, FAR_BANK, isBoatWater, sailSpeed, type BoatKind } from "@colony/shared/boats";
import { bridgePieceAt } from "@colony/shared/bridgePieces";
import { TICK_RATE, TILE_SIZE, TileType, isBridgeTile, isWaterTile } from "@colony/shared/protocol";
import { WaterDepth, waterFastAt, waterFlowAt } from "@colony/shared/water";
import { BOAT_BOARD_TILES, BOAT_MEND_HP, BOAT_MEND_RADIUS_TILES, BOAT_MEND_WOOD, FAR_BANK_TILES, FERRY_LAND_TILES, FERRY_WAGON_SEATS, RAPIDS_CARGO_LOSS, RAPIDS_HULL_DAMAGE, RAPIDS_PUSH } from "./constants.js";
import { lockCalms } from "./locks.js";
import { noCrew } from "./crews.js";
import { boatHands, boatOfHero, floats, nearYard, type Boat } from "./boats.js";
import { clanById, withClan } from "./clans.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { isWalkableTile } from "./pathfinding.js";
import { clans, colonists, players, state } from "./state.js";
import { inBounds, tileAtOrNone, waterDepth } from "./tiles.js";
import { worldWater } from "./worldWater.js";
import type { Colonist, Player } from "./types.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
const flowAt = (x: number, y: number) => (worldWater ? waterFlowAt(worldWater, x, y) : ([0, 0] as const));
export const whiteAt = (x: number, y: number) => !!worldWater && isWaterTile(tileAtOrNone(Math.floor(x), Math.floor(y))) && waterFastAt(worldWater, x, y) && !lockCalms(Math.floor(x), Math.floor(y));

// Under the arches of a bridge: across its span lies deep water on both sides. A sea ship's mast does not pass.
const BRIDGE_WIDEST = 6;
export function underBridge(tx: number, ty: number): boolean {
  if (!isBridgeTile(tileAtOrNone(tx, ty))) return false;
  const [dx, dy] = bridgePieceAt(tileAtOrNone, tx, ty).axis === "h" ? [0, 1] : [1, 0];
  return [1, -1].every((s) => {
    for (let k = 1; k <= BRIDGE_WIDEST; k++) if (!isBridgeTile(tileAtOrNone(tx + dx * s * k, ty + dy * s * k))) return floats(tx + dx * s * k, ty + dy * s * k);
    return false;
  });
}
// May a hull of this kind lie on this tile? White water stops a big hull.
export function hullFits(kind: BoatKind, tx: number, ty: number): boolean {
  if (!isBoatWater(tileAtOrNone(tx, ty))) return kind !== "seaShip" && underBridge(tx, ty);
  if (!floats(tx, ty) && !nearYard(tx, ty)) return false;
  return BOATS[kind].rapids > 0 || !whiteAt(tx + 0.5, ty + 0.5);
}
const HULL = 0.3;
const fitsAt = (kind: BoatKind, x: number, y: number) =>
  hullFits(kind, Math.floor(x - HULL), Math.floor(y - HULL)) && hullFits(kind, Math.floor(x + HULL), Math.floor(y - HULL))
  && hullFits(kind, Math.floor(x - HULL), Math.floor(y + HULL)) && hullFits(kind, Math.floor(x + HULL), Math.floor(y + HULL));

// One step on the heading (hx, hy); white water also carries the boat along. Returns the way made, in tiles.
export function sailStep(b: Boat, hx: number, hy: number, dt: number): number {
  const flow = flowAt(b.x, b.y), white = whiteAt(b.x, b.y), len = Math.hypot(hx, hy), fl = Math.hypot(flow[0], flow[1]);
  let vx = 0, vy = 0;
  if (len) {
    const v = sailSpeed(b.kind, flow, hx, hy, white);
    vx = (hx / len) * v; vy = (hy / len) * v;
    b.dir = Math.atan2(hy, hx);
  }
  if (white && fl) { vx += (flow[0] / fl) * RAPIDS_PUSH; vy += (flow[1] / fl) * RAPIDS_PUSH; }
  const x0 = b.x, y0 = b.y, x1 = b.x + vx * dt, y1 = b.y + vy * dt;
  if (fitsAt(b.kind, x1, y1)) { b.x = x1; b.y = y1; }
  else if (fitsAt(b.kind, x1, b.y)) b.x = x1;
  else if (fitsAt(b.kind, b.x, y1)) b.y = y1;
  return Math.hypot(b.x - x0, b.y - y0);
}

// The rocks: rolled for every tile of white water made. Says what happened ("" = nothing).
export function rapidsRoll(b: Boat, tiles: number, rng: () => number = Math.random): string {
  if (!tiles || rng() >= BOATS[b.kind].rapids * tiles) return "";
  const max = BOATS[b.kind].hp;
  b.hp -= max * (RAPIDS_HULL_DAMAGE[0] + rng() * (RAPIDS_HULL_DAMAGE[1] - RAPIDS_HULL_DAMAGE[0]));
  let lost = 0;
  if (b.cargo && rng() < 0.5) for (const [k, n] of Object.entries(b.cargo)) {
    const gone = Math.ceil((n ?? 0) * RAPIDS_CARGO_LOSS);
    lost += gone;
    if ((n ?? 0) > gone) b.cargo[k as keyof typeof b.cargo] = (n ?? 0) - gone; else delete b.cargo[k as keyof typeof b.cargo];
  }
  if (b.cargo && !Object.keys(b.cargo).length) delete b.cargo;
  return `The ${label(b)} strikes a rock in the rapids${lost ? ` and loses ${lost} of its cargo` : ""}`;
}

// ---- finding a way ----
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const MAX_SEARCH = 900_000;
// The search's scratch, kept between searches and told apart by a stamp: a long way on a big world looks at half a million
// tiles. `mark`: stamp x 4, +1 looked at, +2 done; `fits`: 1 a hull fits, 0 not.
let scratch: { n: number; stamp: number; mark: Uint32Array; g: Float32Array; came: Int32Array; fits: Uint8Array } | undefined;
const heapF: number[] = [], heapI: number[] = [];
function heapPush(f: number, i: number) {
  let k = heapF.length;
  while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heapF[k] = heapF[p]; heapI[k] = heapI[p]; k = p; }
  heapF[k] = f; heapI[k] = i;
}
function heapPop(): number {
  const first = heapI[0], f = heapF.pop()!, i = heapI.pop()!, n = heapF.length;
  if (n) {
    let k = 0;
    for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapF[k] = heapF[c]; heapI[k] = heapI[c]; k = c; }
    heapF[k] = f; heapI[k] = i;
  }
  return first;
}
// The quickest water way between two tiles, as tile centres where it turns; null: there is none for this hull.
export function planSail(kind: BoatKind, from: [number, number], to: [number, number], most = MAX_SEARCH): { path: [number, number][]; seconds: number } | null {
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, goal = to[1] * W + to[0], start = from[1] * W + from[0];
  if (!inBounds(...from) || !inBounds(...to) || !hullFits(kind, ...to)) return null;
  if (scratch?.n !== W * H || scratch.stamp > 1e9) scratch = { n: W * H, stamp: 0, mark: new Uint32Array(W * H), g: new Float32Array(W * H), came: new Int32Array(W * H), fits: new Uint8Array(W * H) };
  const { mark, g, came, fits } = scratch, seen = ++scratch.stamp * 4 - 3, done = seen + 1, still = BOATS[kind].speed;
  // On a long way the guess is held to the boat's own speed: far fewer tiles are looked at, for a way at most a little longer.
  const top = still * (Math.hypot(from[0] - to[0], from[1] - to[1]) > 150 ? 1 : 1.5), est = (x: number, y: number) => Math.sqrt((x - to[0]) ** 2 + (y - to[1]) ** 2) / top;
  const ok = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const i = y * W + x;
    if (mark[i] < seen) { mark[i] = seen; g[i] = Infinity; fits[i] = hullFits(kind, x, y) ? 1 : 0; }
    return fits[i] === 1;
  };
  heapF.length = heapI.length = 0;
  ok(...from);
  g[start] = 0; came[start] = -1;
  heapPush(est(...from), start);
  for (let looked = 0; heapF.length && looked < most;) {
    const at = heapPop();
    if (mark[at] === done) continue;
    mark[at] = done; looked++;
    if (at === goal) {
      const tiles: [number, number][] = [];
      for (let i = goal; i >= 0; i = came[i]) tiles.push([(i % W) + 0.5, Math.floor(i / W) + 0.5]);
      tiles.reverse();
      const path = tiles.filter((p, k) => k === 0 || k === tiles.length - 1 || tiles[k + 1][0] - p[0] !== p[0] - tiles[k - 1][0] || tiles[k + 1][1] - p[1] !== p[1] - tiles[k - 1][1]);
      return { path, seconds: g[goal] };
    }
    // Lakes and the sea lie still.
    const x = at % W, y = (at - x) / W, runs = state.tiles[at] === TileType.DeepWater, flow = runs ? flowAt(x + 0.5, y + 0.5) : null, white = runs && whiteAt(x + 0.5, y + 0.5);
    for (let s = 0; s < 8; s++) {
      const dx = STEPS[s][0], dy = STEPS[s][1], nx = x + dx, ny = y + dy, i = ny * W + nx;
      if (!ok(nx, ny) || mark[i] === done || (s > 3 && !(ok(nx, y) && ok(x, ny)))) continue;
      // A crew takes white water only where the calm way is much longer.
      const c = Math.fround(g[at] + (s > 3 ? Math.SQRT2 : 1) / (flow ? sailSpeed(kind, flow, dx, dy, white) : still) + (white ? 2 : 0));
      if (c >= g[i]) continue;
      g[i] = c; came[i] = at;
      heapPush(c + est(nx, ny), i);
    }
  }
  return null;
}

// ---- the helm ----
// The nearest ground to step out on, within `r` tiles.
export function shoreNear(x: number, y: number, r: number): { x: number; y: number } | null {
  const cx = Math.floor(x), cy = Math.floor(y);
  let best: { x: number; y: number } | null = null, bd = r;
  for (let k = 1; k <= Math.ceil(r) && k <= bd + 1; k++) for (let a = -k; a <= k; a++) for (const [tx, ty] of [[cx + a, cy - k], [cx + a, cy + k], [cx - k, cy + a], [cx + k, cy + a]]) {
    const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
    if (d >= bd || !inBounds(tx, ty) || isWaterTile(tileAtOrNone(tx, ty)) || !isWalkableTile(tx, ty)) continue;
    best = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE }; bd = d;
  }
  return best;
}
const FAR_SHORE_TILES = 400;
// ---- who is aboard (Q4c.4) ----
export const seatsOf = (c: Colonist) => (c.kind === "wagon" ? FERRY_WAGON_SEATS : 1);
export const seatsTaken = (b: Boat) => (b.pilot ? 1 : 0) + (b.aboard ?? []).reduce((n, id) => n + (colonists.has(id) ? seatsOf(colonists.get(id)!) : 0), 0);
export function boardUnit(b: Boat, c: Colonist): boolean {
  if (c.aboard || seatsTaken(b) + seatsOf(c) > BOATS[b.kind].seats) return false;
  (b.aboard ??= []).push(c.id);
  c.aboard = b.id;
  c.targetMobId = null;
  return true;
}
// Everyone steps out at (x, y) px; `on`: they walk on from there along their way (a ferry's far landing).
export function unloadBoat(b: Boat, x: number, y: number, on = false) {
  (b.aboard ?? []).forEach((id, i) => {
    const c = colonists.get(id);
    if (!c) return;
    delete c.aboard;
    // A post out on the water (a deck it fought on) is no post.
    if (floats(c.rallyTileX, c.rallyTileY)) Object.assign(c, { rallyX: x, rallyY: y, rallyTileX: Math.floor(x / TILE_SIZE), rallyTileY: Math.floor(y / TILE_SIZE) });
    c.x = x + ((i % 5) - 2) * 2; c.y = y + ((Math.floor(i / 5) % 5) - 2) * 2;
    if (on) c.path.shift(); else c.path = [];
  });
  delete b.aboard;
}
// Wherever the boat is, its passengers go to the nearest ground.
export function unloadAshore(b: Boat) {
  const at = b.aboard && shoreNear(b.x, b.y, FAR_SHORE_TILES);
  if (at) unloadBoat(b, at.x, at.y);
}
// sim.ts: a unit on a boat does nothing else. One whose boat is gone is a walker again.
export function rides(c: Colonist): boolean {
  if (!c.aboard) return false;
  const on = clans[c.clan ?? 0]?.progress.boats?.find((b) => b.id === c.aboard && b.aboard?.includes(c.id));
  // Q4c.7: in a boarding fight they act for themselves.
  if (on) return !on.fight;
  delete c.aboard;
  return false;
}
function carry(b: Boat) {
  b.aboard = b.aboard!.filter((id) => (colonists.get(id)?.hp ?? 0) > 0);
  if (!b.aboard.length) { delete b.aboard; return; }
  const cos = Math.cos(b.dir ?? 0), sin = Math.sin(b.dir ?? 0);
  b.aboard.forEach((id, i) => {
    const c = colonists.get(id)!, along = ((i % 6) - 2.5) * 0.3, across = ((Math.floor(i / 6) % 4) - 1.5) * 0.25;
    c.aboard = b.id;
    c.x = (b.x + along * cos - across * sin) * TILE_SIZE; c.y = (b.y + along * sin + across * cos) * TILE_SIZE;
  });
}
// Tiles from (x, y) round the water, trees and walls not counted, up to `limit`: is a far shore really over the water?
function dryWay(x: number, y: number, limit: number): (x: number, y: number) => number {
  const W = state.WORLD_TILES_X, steps = new Map<number, number>([[y * W + x, 0]]);
  for (const i of steps.keys()) {
    const n = steps.get(i)! + 1, cx = i % W, cy = Math.floor(i / W);
    if (n <= limit) for (const [dx, dy] of STEPS.slice(0, 4)) {
      const nx = cx + dx, ny = cy + dy;
      if (inBounds(nx, ny) && !steps.has(ny * W + nx) && waterDepth(nx, ny) !== WaterDepth.Deep) steps.set(ny * W + nx, n);
    }
  }
  return (a, b) => steps.get(b * W + a) ?? Infinity;
}
// The nearest shore over the water that cannot be walked to (or only a long way round): its berth.
export function farBank(b: Boat): { name: string; x: number; y: number } | null {
  const home = shoreNear(b.x, b.y, FERRY_LAND_TILES);
  if (!home) return null;
  const round = dryWay(Math.floor(home.x / TILE_SIZE), Math.floor(home.y / TILE_SIZE), 160), found: { x: number; y: number; d: number }[] = [];
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12;
    let last: { x: number; y: number; d: number } | null = null;
    for (let d = 1; d <= FAR_BANK_TILES; d++) {
      const x = Math.floor(b.x + Math.cos(a) * d), y = Math.floor(b.y + Math.sin(a) * d);
      if (!inBounds(x, y) || !isWaterTile(tileAtOrNone(x, y))) break;
      if (d >= 4 && hullFits(b.kind, x, y)) last = { x, y, d };
    }
    if (last) found.push(last);
  }
  for (const f of found.sort((p, q) => p.d - q.d)) {
    const at = shoreNear(f.x + 0.5, f.y + 0.5, FERRY_LAND_TILES);
    if (!at || Math.hypot(at.x - home.x, at.y - home.y) < 6 * TILE_SIZE) continue;
    if (round(Math.floor(at.x / TILE_SIZE), Math.floor(at.y / TILE_SIZE)) > Math.min(160, 4 * f.d + 30)) return { name: FAR_BANK, x: f.x, y: f.y };
  }
  return null;
}
// The hero leaves the helm: ashore within reach, or (`wash`: the boat is lost or goes home) wherever land is nearest.
export function leaveBoat(b: Boat, wash = false): boolean {
  if (wash) unloadAshore(b);
  const p = [...players.values()].find((q) => q.profileKey === b.pilot);
  if (!p) { delete b.pilot; return true; }
  const at = shoreNear(b.x, b.y, wash ? FAR_SHORE_TILES : BOAT_BOARD_TILES);
  if (!at) return false;
  delete b.pilot;
  p.x = at.x; p.y = at.y; p.moveSpeed = 0;
  if (b.aboard) unloadBoat(b, at.x, at.y);
  return true;
}
// E by the water: take the helm of the nearest boat of the clan, or step ashore. False: nothing to do with a boat.
export function heroBoatInteract(p: Player, target?: { x: number; y: number }): boolean {
  const mine = boatOfHero(p);
  if (mine?.fight) { boatHands.inFight(p, mine); return true; }
  if (mine) {
    if (leaveBoat(mine)) sendEvent(p, "build", `You step ashore from the ${label(mine)}`);
    else sendEvent(p, "build", "Too far from the shore to step out: steer closer to land");
    return true;
  }
  const px = p.x / TILE_SIZE, py = p.y / TILE_SIZE, d = (b: Boat) => Math.hypot(b.x - px, b.y - py);
  const near = (clanById(p.clan ?? 0).progress.boats ?? []).filter((b) => d(b) <= BOAT_BOARD_TILES && (!target || Math.hypot(b.x - target.x - 0.5, b.y - target.y - 0.5) <= 2)).sort((a, b) => d(a) - d(b));
  const b = near.find((q) => !q.pilot && !q.errand && !q.fight);
  if (!b) { if (near.length) sendEvent(p, "build", "Someone else has the helm"); return near.length > 0; }
  // A rowboat the hero can row alone.
  if (b.laidUp && b.kind !== "rowboat") { sendEvent(p, "build", noCrew(b)); return true; }
  b.pilot = p.profileKey;
  delete b.route; delete b.bound; delete b.trade;
  // Followers beside the hero come along, as many as there are seats.
  for (const c of colonists.values()) if (c.follow === p.profileKey && c.hp > 0 && !c.ghost && Math.hypot(c.x - p.x, c.y - p.y) < 8 * TILE_SIZE) boardUnit(b, c);
  sendEvent(p, "build", `You take the helm of the ${label(b)}: steer with the walking keys, E by the shore to step out`);
  return true;
}
boatHands.interact = heroBoatInteract;
boatHands.canLand = (p) => { const b = boatOfHero(p); return !b || !!b.fight || !!shoreNear(b.x, b.y, BOAT_BOARD_TILES); };
// sim.ts, in place of walking: true while the hero is on a boat.
export function sailHero(p: Player, dt: number): boolean {
  const b = boatOfHero(p);
  if (!b || b.fight) return false;
  if (p.dead) { leaveBoat(b, true); return true; }
  const made = sail(b, p.input.dx, p.input.dy, dt);
  if (boatOfHero(p) !== b) return true;
  p.x = b.x * TILE_SIZE; p.y = b.y * TILE_SIZE;
  p.moveSpeed = p.input.dx || p.input.dy ? (made / dt) * TILE_SIZE : 0;
  return true;
}

// Sunk or taken: whoever is on it gets to the nearest shore.
export function boatLost(b: Boat) {
  leaveBoat(b, true);
  state.progress.boats = state.progress.boats!.filter((q) => q !== b);
  if (!state.progress.boats.length) delete state.progress.boats;
}
// Broken up in the last moments, sent as going down (not saved; the client draws it).
const WRECK_TICKS = 3 * TICK_RATE;
let wrecks: { until: number; row: ReturnType<typeof boatsPayloadFor>[number] }[] = [];
export const wreckOf = (b: Boat, id: string, clan: number) => { wrecks.push({ until: state.cycleTick + WRECK_TICKS, row: [id, b.kind, Math.round(b.x * TILE_SIZE), Math.round(b.y * TILE_SIZE), b.dir ?? 0, 0, clan, 3] }); };
export function boatSinks(b: Boat) {
  wreckOf(b, b.id, state.clan.id);
  boatLost(b);
}
// ---- each tick ----
function sail(b: Boat, hx: number, hy: number, dt: number): number {
  const white = whiteAt(b.x, b.y), made = sailStep(b, hx, hy, dt), hit = white ? rapidsRoll(b, made) : "";
  if (!hit) return made;
  if (b.hp > 0) broadcastEvent("build", hit);
  else {
    boatSinks(b);
    broadcastEvent("build", `${hit}. It breaks up and sinks`);
  }
  return made;
}
export function stepSailing(dt: number) {
  for (const c of clans) if (c?.progress.boats?.length) withClan(c, () => {
    for (const b of [...state.progress.boats!]) {
      if (b.fight) continue;
      if (b.route && !b.pilot) followRoute(b, dt);
      if (b.aboard) carry(b);
      // Nobody aboard ties a boat up: it only drifts in white water while someone sails it.
      if (state.cycleTick % 20 === 0) mend(b);
    }
  });
}
function followRoute(b: Boat, dt: number) {
  const next = b.route![0], d = Math.hypot(next[0] - b.x, next[1] - b.y);
  if (d < 0.35) {
    b.route!.shift();
    if (b.route!.length) return;
    delete b.route;
    if (!b.ferry && !b.trade && !b.errand && b.bound !== "home") broadcastEvent("build", `The ${label(b)} reaches ${b.bound ?? "its berth"}`);
    delete b.bound;
    return;
  }
  const made = sail(b, next[0] - b.x, next[1] - b.y, dt);
  // Pushed off its line, or a bridge or a closed way in front: look again, now and then.
  if (made < 0.001 && state.cycleTick % 40 === 0) {
    const goal = b.route![b.route!.length - 1], way = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], [Math.floor(goal[0]), Math.floor(goal[1])]);
    if (way) b.route = way.path; else { delete b.route; delete b.bound; broadcastEvent("build", `The ${label(b)} finds its way blocked and waits`); }
  }
}
// Once a second a moored boat is mended at the clan's own yard, a little wood at a time.
function mend(b: Boat) {
  const max = BOATS[b.kind].hp;
  if (b.hp >= max || b.route || b.pilot || !nearYard(Math.floor(b.x), Math.floor(b.y), BOAT_MEND_RADIUS_TILES, state.clan.id)) return;
  if (!state.creative) { if ((state.stock.wood ?? 0) < BOAT_MEND_WOOD) return; state.stock.wood -= BOAT_MEND_WOOD; }
  b.hp = Math.min(max, b.hp + BOAT_MEND_HP);
}

// The Boats tab: send a boat to a harbour, or stop it (null).
export function handleBoatOrder(p: Player, id: unknown, to: unknown, havens: (kind: BoatKind) => { name: string; x: number; y: number }[]) {
  withClan(clanById(p.clan ?? 0), () => {
    const b = state.progress.boats?.find((q) => q.id === id);
    if (!b) return;
    if (to === null) { delete b.route; delete b.bound; return; }
    if (b.fight || b.ferry || b.trade || b.errand) return sendEvent(p, "build", "That boat is busy");
    if (b.pilot) return sendEvent(p, "build", "Someone has the helm of that boat");
    if (b.laidUp) return sendEvent(p, "build", noCrew(b));
    const h = to === FAR_BANK ? farBank(b) : havens(b.kind).find((q) => q.name === to);
    if (!h) { if (to === FAR_BANK) sendEvent(p, "build", "There is no far bank near here that wants a boat"); return; }
    const way = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], [h.x, h.y]);
    if (!way) return sendEvent(p, "build", `There is no water way for a ${label(b)} from here to ${h.name}${BOATS[b.kind].rapids ? "" : " without rapids: a Lock built beside them opens a river to it"}`);
    b.route = way.path; b.bound = h.name;
    sendEvent(p, "build", `The ${label(b)} sets out for ${h.name}, about ${Math.max(1, Math.round(way.seconds))} seconds away`);
  });
}
// The nearest boats for drawing: [id, kind, x, y (px), heading, hull 0-1, clan, 1 = someone at the helm].
export function boatsPayloadFor(near: ((x: number, y: number) => boolean) | null): [string, BoatKind, number, number, number, number, number, 0 | 1 | 2 | 3 | 4, number?][] {
  const out: ReturnType<typeof boatsPayloadFor> = [];
  for (const c of clans) for (const b of c?.progress.boats ?? []) {
    const x = Math.round(b.x * TILE_SIZE * 10) / 10, y = Math.round(b.y * TILE_SIZE * 10) / 10;
    if (!near || near(x, y)) out.push([b.id, b.kind, x, y, Math.round((b.dir ?? 0) * 100) / 100, Math.round((b.hp / BOATS[b.kind].hp) * 100) / 100, c.id, b.fight ? (b.fight.startsWith("beast") ? 4 : 2) : b.pilot || b.route ? 1 : 0, ...(b.fire ? [Math.round(b.fire * 20) / 20] : []) as [number?]]);
  }
  wrecks = wrecks.filter((w) => w.until > state.cycleTick && w.until <= state.cycleTick + WRECK_TICKS);
  for (const { row } of wrecks) if (!near || near(row[2], row[3])) out.push(row);
  return out;
}
