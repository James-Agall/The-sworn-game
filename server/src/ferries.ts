// Q4c.4 ferries: a boat set to run between two harbours (the Boats tab) carries whoever of its clan has a way across there:
// villagers, soldiers and carts. pathfinding.ts asks for a way by ferry when there is none on foot, or only a very long
// one; walkers wait at the landing, the boat comes for them, and they walk on from the far side.
import { BOATS, FAR_BANK } from "@colony/shared/boats";
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { FERRY_LAND_TILES, FERRY_LOAD_TICKS, FERRY_MAX_SECONDS, FERRY_SHORTER, FERRY_WAGON_SEATS } from "./constants.js";
import { type Boat } from "./boats.js";
import { noCrew } from "./crews.js";
import { clanById, withClan } from "./clans.js";
import { sendEvent } from "./construction.js";
import { ferryHop } from "./ferryHop.js";
import { boardUnit, farBank, planSail, seatsOf, shoreNear, unloadAshore, unloadBoat } from "./sailing.js";
import { clans, colonists, state } from "./state.js";
import type { Colonist, Player, TileCoord } from "./types.js";

const lines = () => (state.progress.boats ?? []).filter((b) => b.ferry);
const far = (a: TileCoord, b: TileCoord) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

ferryHop.running = () => !!state.progress.boats?.some((b) => b.ferry);
ferryHop.path = (start, goal, walk) => {
  if (state.hostileMover || !state.progress.boats) return null;
  let best: { path: TileCoord[]; cost: number } | null = null;
  for (const b of lines()) if (!ferryHop.wagon || BOATS[b.kind].seats >= FERRY_WAGON_SEATS) for (const [from, to] of [[0, 1], [1, 0]]) {
    const a = b.ferry!.land[from], z = b.ferry!.land[to];
    // The crossing counts as the tiles walked in its time, the wait for it included.
    const cross = 10 + (b.ferry!.seconds * 100) / TILE_SIZE;
    if (best && far(start, a) + cross + far(z, goal) >= best.cost) continue;
    const there = far(start, a) ? walk(start, a) : [], on = there && (far(z, goal) ? walk(z, goal) : []);
    if (!there || !on) continue;
    const cost = there.length + cross + on.length;
    if (!best || cost < best.cost) best = { path: [...(there.length ? there : [a]), z, ...on], cost };
  }
  return best && best.path;
};
// Worth looking for a ferry though there is a way on foot: it is long, and a landing lies much nearer.
ferryHop.shorter = (start, goal, walked) => {
  if (walked < 60 || state.hostileMover || !state.progress.boats) return false;
  return lines().some((b) => [[0, 1], [1, 0]].some(([i, j]) => (far(start, b.ferry!.land[i]) + far(b.ferry!.land[j], goal) + (b.ferry!.seconds * 100) / TILE_SIZE) * FERRY_SHORTER < walked));
};

// Who waits at a landing: the tick they last asked.
const waiting = new Map<string, { at: string; tick: number }>();
const keyOf = (b: Boat, side: number) => `${b.id}:${side}`;
ferryHop.wait = (who, to) => {
  const c = colonists.get((who as Colonist).id);
  if (c !== who) return false;
  for (const b of clans[c.clan ?? 0]?.progress.boats ?? []) {
    if (!b.ferry || seatsOf(c) > BOATS[b.kind].seats) continue;
    const side = b.ferry.land.findIndex((l) => l.x === to.x && l.y === to.y);
    if (side < 0) continue;
    const from = b.ferry.land[1 - side];
    if (Math.hypot(c.x / TILE_SIZE - from.x - 0.5, c.y / TILE_SIZE - from.y - 0.5) > 3) continue;
    waiting.set(c.id, { at: `${c.clan ?? 0}:${keyOf(b, 1 - side)}`, tick: state.cycleTick });
    return true;
  }
  return false;
};

// Each tick (sim.ts), after sailing.ts has moved the boats: ferries load, cross and unload.
export function stepFerries() {
  for (const clan of clans) if (clan?.progress.boats?.length) withClan(clan, () => {
    for (const b of state.progress.boats!) {
      if (b.ferry && !b.pilot && !b.route && !b.fight) runFerry(b, clan.id);
    }
  });
}
function runFerry(b: Boat, clan: number) {
  const f = b.ferry!, side = f.berth.findIndex(([x, y]) => Math.hypot(b.x - x - 0.5, b.y - y - 0.5) < 1);
  if (side < 0) return sendTo(b, 0);
  const land = f.land[side];
  if (b.aboard && f.to === side) { unloadBoat(b, (land.x + 0.5) * TILE_SIZE, (land.y + 0.5) * TILE_SIZE, true); delete f.to; f.since = state.cycleTick; }
  const queue = (s: number) => [...waiting].filter(([id, w]) => w.at === `${clan}:${keyOf(b, s)}` && state.cycleTick - w.tick <= 2 && colonists.has(id)).map(([id]) => colonists.get(id)!);
  let full = false;
  for (const c of queue(side)) if (!c.aboard) {
    if (!boardUnit(b, c)) { full = true; continue; }
    waiting.delete(c.id);
    f.since = state.cycleTick;
  }
  if (b.aboard) { f.to = 1 - side; if (full || state.cycleTick - (f.since ?? 0) >= FERRY_LOAD_TICKS) sendTo(b, 1 - side); }
  else if (queue(1 - side).length) sendTo(b, 1 - side);
  if (state.cycleTick % (30 * TICK_RATE) === 0) for (const [id, w] of waiting) if (state.cycleTick - w.tick > TICK_RATE) waiting.delete(id);
}
function sendTo(b: Boat, side: number) {
  if (state.cycleTick % 10) return;
  const way = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], b.ferry!.berth[side]);
  if (way) { b.route = way.path; b.bound = b.ferry!.name; }
  else if (state.cycleTick % 200 === 0) { if (b.aboard) unloadAshore(b); delete b.ferry; }
}
// The Boats tab: this boat runs as a ferry between the harbour it lies in and another, or stops (null).
export function handleBoatFerry(p: Player, id: unknown, to: unknown, havens: (kind: Boat["kind"]) => { name: string; x: number; y: number }[]) {
  withClan(clanById(p.clan ?? 0), () => {
    const b = state.progress.boats?.find((q) => q.id === id);
    if (!b) return;
    if (to === null) { if (b.aboard) unloadAshore(b); delete b.ferry; delete b.route; delete b.bound; return; }
    if (b.pilot || b.route || b.trade || b.errand || b.fight) return sendEvent(p, "build", "That boat is under way");
    if (b.laidUp) return sendEvent(p, "build", noCrew(b));
    const h = to === FAR_BANK ? farBank(b) : havens(b.kind).find((q) => q.name === to);
    if (!h) { if (to === FAR_BANK) sendEvent(p, "build", "There is no far bank near here that wants a ferry"); return; }
    const berth: [[number, number], [number, number]] = [[Math.floor(b.x), Math.floor(b.y)], [h.x, h.y]];
    const land = berth.map(([x, y]) => shoreNear(x + 0.5, y + 0.5, FERRY_LAND_TILES));
    if (!land[0] || !land[1]) return sendEvent(p, "build", land[0] ? `There is no landing by the berth at ${h.name}` : "A ferry starts from a berth by the shore: moor it closer to land");
    const way = planSail(b.kind, ...berth);
    if (!way || way.path.length < 2) return sendEvent(p, "build", `There is no water way from here to ${h.name}`);
    if (way.seconds > FERRY_MAX_SECONDS) return sendEvent(p, "build", `${h.name} is too far for a ferry (${Math.round(way.seconds)} seconds; at most ${FERRY_MAX_SECONDS})`);
    b.ferry = { name: h.name, berth, land: land.map((l) => ({ x: Math.floor(l!.x / TILE_SIZE), y: Math.floor(l!.y / TILE_SIZE) })) as [TileCoord, TileCoord], seconds: way.seconds };
    sendEvent(p, "build", `The ${BOATS[b.kind].label.toLowerCase()} now runs as a ferry to ${h.name}: it carries ${BOATS[b.kind].seats} at a time`);
  });
}
