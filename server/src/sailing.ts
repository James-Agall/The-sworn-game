// Q4c.3 boats on the water: where a hull may go, how the current helps or holds it, white water, a hero at the helm, and
// boats sent somewhere on their own. A boat keeps to deep water; only by a Dock or Shipyard may it come into the shallows.
import { BOATS, isBoatWater, sailSpeed, type BoatKind } from "@colony/shared/boats";
import { TILE_SIZE, isWaterTile } from "@colony/shared/protocol";
import { waterFastAt, waterFlowAt } from "@colony/shared/water";
import { BOAT_BOARD_TILES, BOAT_MEND_HP, BOAT_MEND_RADIUS_TILES, BOAT_MEND_WOOD, RAPIDS_CARGO_LOSS, RAPIDS_HULL_DAMAGE, RAPIDS_PUSH } from "./constants.js";
import { boatHands, boatOfHero, floats, nearYard, type Boat } from "./boats.js";
import { clanById, withClan } from "./clans.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { isWalkableTile } from "./pathfinding.js";
import { clans, players, state } from "./state.js";
import { inBounds, tileAtOrNone } from "./tiles.js";
import { worldWater } from "./worldWater.js";
import type { Player } from "./types.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
const flowAt = (x: number, y: number) => (worldWater ? waterFlowAt(worldWater, x, y) : ([0, 0] as const));
export const whiteAt = (x: number, y: number) => !!worldWater && isWaterTile(tileAtOrNone(Math.floor(x), Math.floor(y))) && waterFastAt(worldWater, x, y);

// May a hull of this kind lie on this tile? White water stops a big hull.
export function hullFits(kind: BoatKind, tx: number, ty: number): boolean {
  if (!isBoatWater(tileAtOrNone(tx, ty))) return false;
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
interface Node { i: number; g: number; f: number }
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const MAX_SEARCH = 900_000;
// The quickest water way between two tiles, as tile centres where it turns; null: there is none for this hull.
export function planSail(kind: BoatKind, from: [number, number], to: [number, number]): { path: [number, number][]; seconds: number } | null {
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, goal = to[1] * W + to[0], start = from[1] * W + from[0];
  if (!inBounds(...from) || !inBounds(...to) || !hullFits(kind, ...to)) return null;
  const top = BOATS[kind].speed * 1.5, est = (x: number, y: number) => Math.hypot(x - to[0], y - to[1]) / top;
  const g = new Map<number, number>([[start, 0]]), came = new Map<number, number>(), done = new Set<number>();
  const heap: Node[] = [{ i: start, g: 0, f: est(...from) }];
  const push = (n: Node) => { let k = heap.push(n) - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p].f <= n.f) break; heap[k] = heap[p]; k = p; } heap[k] = n; };
  const pop = () => {
    const first = heap[0], last = heap.pop()!;
    if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= last.f) break; heap[k] = heap[c]; k = c; } heap[k] = last; }
    return first;
  };
  const fit = new Map<number, boolean>();
  const ok = (x: number, y: number) => { const i = y * W + x; let v = fit.get(i); if (v === undefined) fit.set(i, v = x >= 0 && y >= 0 && x < W && y < H && hullFits(kind, x, y)); return v; };
  while (heap.length && done.size < MAX_SEARCH) {
    const n = pop();
    if (done.has(n.i)) continue;
    done.add(n.i);
    if (n.i === goal) {
      const tiles = [goal];
      while (tiles[0] !== start) tiles.unshift(came.get(tiles[0])!);
      const at = tiles.map((i): [number, number] => [(i % W) + 0.5, Math.floor(i / W) + 0.5]);
      const path = at.filter((p, k) => k === 0 || k === at.length - 1 || at[k + 1][0] - p[0] !== p[0] - at[k - 1][0] || at[k + 1][1] - p[1] !== p[1] - at[k - 1][1]);
      return { path, seconds: n.g };
    }
    const x = n.i % W, y = Math.floor(n.i / W), flow = flowAt(x + 0.5, y + 0.5), white = whiteAt(x + 0.5, y + 0.5);
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy, i = ny * W + nx;
      if (!ok(nx, ny) || done.has(i) || (dx && dy && !(ok(x + dx, y) && ok(x, y + dy)))) continue;
      // A crew takes white water only where the calm way is much longer.
      const c = n.g + Math.hypot(dx, dy) / sailSpeed(kind, flow, dx, dy, white) + (white ? 2 : 0);
      if (c >= (g.get(i) ?? Infinity)) continue;
      g.set(i, c); came.set(i, n.i);
      push({ i, g: c, f: c + est(nx, ny) });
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
// The hero leaves the helm: ashore within reach, or (`wash`: the boat is lost or goes home) wherever land is nearest.
export function leaveBoat(b: Boat, wash = false): boolean {
  const p = [...players.values()].find((q) => q.profileKey === b.pilot);
  if (!p) { delete b.pilot; return true; }
  const at = shoreNear(b.x, b.y, wash ? FAR_SHORE_TILES : BOAT_BOARD_TILES);
  if (!at) return false;
  delete b.pilot;
  p.x = at.x; p.y = at.y; p.moveSpeed = 0;
  return true;
}
// E by the water: take the helm of the nearest boat of the clan, or step ashore. False: nothing to do with a boat.
export function heroBoatInteract(p: Player, target?: { x: number; y: number }): boolean {
  const mine = boatOfHero(p);
  if (mine) {
    if (leaveBoat(mine)) sendEvent(p, "build", `You step ashore from the ${label(mine)}`);
    else sendEvent(p, "build", "Too far from the shore to step out: steer closer to land");
    return true;
  }
  const px = p.x / TILE_SIZE, py = p.y / TILE_SIZE, d = (b: Boat) => Math.hypot(b.x - px, b.y - py);
  const near = (clanById(p.clan ?? 0).progress.boats ?? []).filter((b) => d(b) <= BOAT_BOARD_TILES && (!target || Math.hypot(b.x - target.x - 0.5, b.y - target.y - 0.5) <= 2)).sort((a, b) => d(a) - d(b));
  const b = near.find((q) => !q.pilot);
  if (!b) { if (near.length) sendEvent(p, "build", "Someone else has the helm"); return near.length > 0; }
  b.pilot = p.profileKey;
  delete b.route; delete b.bound;
  sendEvent(p, "build", `You take the helm of the ${label(b)}: steer with the walking keys, E by the shore to step out`);
  return true;
}
boatHands.interact = heroBoatInteract;
// sim.ts, in place of walking: true while the hero is on a boat.
export function sailHero(p: Player, dt: number): boolean {
  const b = boatOfHero(p);
  if (!b) return false;
  if (p.dead) { leaveBoat(b, true); return true; }
  const made = sail(b, p.input.dx, p.input.dy, dt);
  if (boatOfHero(p) !== b) return true;
  p.x = b.x * TILE_SIZE; p.y = b.y * TILE_SIZE;
  p.moveSpeed = p.input.dx || p.input.dy ? (made / dt) * TILE_SIZE : 0;
  return true;
}

// ---- each tick ----
function sail(b: Boat, hx: number, hy: number, dt: number): number {
  const white = whiteAt(b.x, b.y), made = sailStep(b, hx, hy, dt), hit = white ? rapidsRoll(b, made) : "";
  if (!hit) return made;
  if (b.hp > 0) broadcastEvent("build", hit);
  else {
    leaveBoat(b, true);
    state.progress.boats = state.progress.boats!.filter((q) => q !== b);
    if (!state.progress.boats.length) delete state.progress.boats;
    broadcastEvent("build", `${hit}. It breaks up and sinks`);
  }
  return made;
}
export function stepSailing(dt: number) {
  for (const c of clans) if (c?.progress.boats?.length) withClan(c, () => {
    for (const b of [...state.progress.boats!]) {
      if (b.route && !b.pilot) followRoute(b, dt);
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
    broadcastEvent("build", `The ${label(b)} reaches ${b.bound ?? "its berth"}`);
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
    if (b.pilot) return sendEvent(p, "build", "Someone has the helm of that boat");
    const h = havens(b.kind).find((q) => q.name === to);
    if (!h) return;
    const way = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], [h.x, h.y]);
    if (!way) return sendEvent(p, "build", `There is no water way for a ${label(b)} from here to ${h.name}${BOATS[b.kind].rapids ? "" : " without rapids"}`);
    b.route = way.path; b.bound = h.name;
    sendEvent(p, "build", `The ${label(b)} sets out for ${h.name}, about ${Math.max(1, Math.round(way.seconds))} seconds away`);
  });
}
// The nearest boats for drawing: [id, kind, x, y (px), heading, hull 0-1, clan, 1 = someone at the helm].
export function boatsPayloadFor(near: ((x: number, y: number) => boolean) | null): [string, BoatKind, number, number, number, number, number, 0 | 1][] {
  const out: ReturnType<typeof boatsPayloadFor> = [];
  for (const c of clans) for (const b of c?.progress.boats ?? []) {
    const x = Math.round(b.x * TILE_SIZE * 10) / 10, y = Math.round(b.y * TILE_SIZE * 10) / 10;
    if (!near || near(x, y)) out.push([b.id, b.kind, x, y, Math.round((b.dir ?? 0) * 100) / 100, Math.round((b.hp / BOATS[b.kind].hp) * 100) / 100, c.id, b.pilot || b.route ? 1 : 0]);
  }
  return out;
}
