// Q4c.6 the host by sea: when ships of the clan with room for everyone lie near it, a journey on the world map may board
// them, sail to the port (a yard of the clan or a town it knows) that is handiest for the goal, and go on by land from
// there. hostTravel.ts runs the journey; the ships go with it and stay where they land.
import { BOATS, type BoatKind } from "@colony/shared/boats";
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { EMBARK_TICKS, FLEET_NEAR_TILES } from "./constants.js";
import type { Boat } from "./boats.js";
import { idle } from "./barges.js";
import type { Journey, RoadPoint } from "./onRoad.js";
import { havens } from "./ports.js";
import { planSail, shoreNear } from "./sailing.js";
import { clanById, withClan } from "./clans.js";
import { state } from "./state.js";

interface Spot { x: number; y: number }
type LandRoute = (from: Spot, to: Spot) => RoadPoint[] | null;
export interface Voyage { path: RoadPoint[]; ships: string[]; name: string }

// The fewest ships and barges near `from` that take `people`; null: not enough room.
function fleetNear(from: Spot, people: number): Boat[] | null {
  const out: Boat[] = [];
  let seats = 0;
  const near = (state.progress.boats ?? []).filter((b) => (b.kind === "seaShip" || b.kind === "riverBarge") && idle(b) && Math.hypot(b.x - from.x, b.y - from.y) <= FLEET_NEAR_TILES)
    .sort((a, b) => BOATS[b.kind].seats - BOATS[a.kind].seats);
  for (const b of near) { if (seats >= people) break; out.push(b); seats += BOATS[b.kind].seats; }
  return seats >= people && out.length ? out : null;
}
export const journeyShips = (j: Pick<Journey, "ships" | "clan">): Boat[] => (clanById(j.clan).progress.boats ?? []).filter((b) => j.ships?.includes(b.id));
// Is a host with this way on the water now?
export function atSea(j: Pick<Journey, "start" | "path">, tick: number): boolean {
  const t = tick - j.start, next = j.path.find((p) => p.t > t);
  return !!next?.wet;
}

// The map asks for the same way every second while a place is chosen: kept for half a minute.
const kept = new Map<string, { at: number; way: ReturnType<typeof planSail> }>();
function sailWay(kind: BoatKind, from: [number, number], to: [number, number]) {
  const key = `${state.WORLD_TILES_X}:${kind}:${from}:${to}`, had = kept.get(key);
  if (had && Math.abs(state.cycleTick - had.at) < 30 * TICK_RATE) return had.way;
  if (kept.size > 30) kept.clear();
  const way = planSail(kind, from, to);
  kept.set(key, { at: state.cycleTick, way });
  return way;
}
// The way by sea in the active clan's context. `aboard`: ships the host is on already, out at sea.
export function planVoyage(from: Spot, to: Spot, people: number, land: LandRoute, aboard?: Boat[]): Voyage | null {
  const fleet = aboard?.length ? aboard : fleetNear(from, people);
  if (!fleet) return null;
  // The whole fleet keeps to water its choosiest hull can sail, at the pace of its slowest.
  const kind: BoatKind = fleet.some((b) => b.kind === "seaShip") ? "seaShip" : "riverBarge";
  const slow = BOATS[kind].speed / Math.min(...fleet.map((b) => BOATS[b.kind].speed)), lead = fleet[0];
  const embark = aboard?.length ? [{ ...from, t: 0 }] : land(from, { x: lead.x, y: lead.y });
  if (!embark) return null;
  const board = embark[embark.length - 1].t + (aboard?.length ? 0 : EMBARK_TICKS);
  let best: Voyage | null = null;
  for (const h of havens(kind).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y)).slice(0, 3)) {
    if (Math.hypot(h.x - lead.x, h.y - lead.y) < 8) continue;
    const shore = shoreNear(h.x + 0.5, h.y + 0.5, 12), way = shore && sailWay(kind, [Math.floor(lead.x), Math.floor(lead.y)], [h.x, h.y]);
    if (!shore || !way) continue;
    const on = land({ x: shore.x / TILE_SIZE, y: shore.y / TILE_SIZE }, to);
    if (!on) continue;
    const whole = way.path.reduce((n, q, i) => n + (i ? Math.hypot(q[0] - way.path[i - 1][0], q[1] - way.path[i - 1][1]) : 0), 0) || 1, sail = way.seconds * TICK_RATE * slow;
    let made = 0;
    const sea = way.path.map((q, i): RoadPoint => {
      if (i) made += Math.hypot(q[0] - way.path[i - 1][0], q[1] - way.path[i - 1][1]);
      return { x: q[0], y: q[1], t: Math.round(board + (sail * made) / whole), wet: true };
    });
    const path = [...embark, ...sea, ...on.map((q) => ({ ...q, t: Math.round(board + sail + EMBARK_TICKS + q.t) }))];
    if (!best || path[path.length - 1].t < best.path[best.path.length - 1].t) best = { path, ships: fleet.map((b) => b.id), name: h.name };
  }
  return best;
}

// The ships of a journey are kept for it, go where the host sails, and lie at the landing afterwards.
export function takeShips(j: Journey) {
  for (const b of journeyShips(j)) { b.errand = j.key; delete b.route; delete b.bound; delete b.pilot; delete b.aboard; }
}
export function freeShips(j: Journey) {
  for (const b of journeyShips(j)) if (b.errand === j.key) delete b.errand;
  delete j.ships;
}
// Everyone is ashore: the ships lie at the landing, free for other work.
export function landShips(j: Journey, tick: number) {
  if (!j.ships) return;
  const last = j.path.filter((p) => p.wet).pop();
  if (last && last.t > tick - j.start) return;
  if (last) moveShips(j, last);
  freeShips(j);
}
export function moveShips(j: Journey, at: Spot) {
  journeyShips(j).forEach((b, i) => {
    // In line, one behind the other's quarter.
    b.dir = Math.atan2(at.y - b.y, at.x - b.x) || b.dir;
    b.x = at.x; b.y = at.y;
    if (i) withClan(clanById(j.clan), () => berthBeside(b, i));
  });
}
function berthBeside(b: Boat, i: number) {
  const way = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], [Math.floor(b.x) + (i % 2 ? 3 : -3) * Math.ceil(i / 2), Math.floor(b.y)], 200);
  const end = way?.path[way.path.length - 1];
  if (end) { b.x = end[0]; b.y = end[1]; }
}
