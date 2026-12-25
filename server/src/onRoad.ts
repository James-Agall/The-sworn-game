// Q4b.2 hosts travelling on the world map (hostTravel.ts moves them): the store only, a leaf so that followers.ts, armyUpkeep.ts
// and saves.ts can read it. The soldiers of a host on the road are off the map, like followers in a room with their hero.
import type { Colonist } from "./types.js";
import { colonists } from "./state.js";

// A point of the way, in tiles, and the ticks from the start at which the host is there.
// `wet`: reached by water (Q4c.5).
export interface RoadPoint { x: number; y: number; t: number; wet?: true }
export interface Journey {
  // The hero's profile key and clan.
  key: string;
  clan: number;
  units: Colonist[];
  start: number;
  path: RoadPoint[];
  // The region it is bound for (its id) and the name shown.
  region: number;
  name: string;
  // Q4b.3: what it goes to fight: a site's id or a warband's.
  attack?: string;
  // Q4b.11: how slow the roads were when its times were reckoned.
  slow?: number;
  // Q4c.6: the ships it goes by (boat ids).
  ships?: string[];
}
export const journeys = new Map<string, Journey>();

export const roadUnits = (): Colonist[] => [...journeys.values()].flatMap((j) => j.units.filter((c) => c.hp > 0));
export const unitOnRoad = (id: string): Colonist | undefined => {
  for (const j of journeys.values()) for (const c of j.units) if (c.id === id) return c;
  return undefined;
};
// Someone leaving the host on the way (paid off, deserted).
export function leaveRoad(id: string) {
  for (const j of journeys.values()) j.units = j.units.filter((c) => c.id !== id);
}
export function roadPosition(j: Pick<Journey, "start" | "path">, tick: number): { x: number; y: number } {
  const t = tick - j.start, i = j.path.findIndex((p) => p.t >= t);
  if (i < 0) return j.path[j.path.length - 1];
  const b = j.path[i], a = j.path[Math.max(0, i - 1)], f = b.t > a.t ? Math.max(0, (t - a.t) / (b.t - a.t)) : 1;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

// Q4b.7 supply caravans on their way from a town to the host (supplyCaravans.ts), numbers only like the host itself.
export interface CaravanGoods { food: number; ammo: number; kits: number; medicine: number }
export interface SupplyCaravan {
  id: string;
  clan: number;
  from: string;
  goods: CaravanGoods;
  start: number;
  path: RoadPoint[];
  // The chance of being raided on this leg, and the tick at which it is (undefined: it gets through).
  risk: number;
  raidAt?: number;
  slow?: number;
  // Q4c.5: it goes by this boat, which leaves its berth (`home`) at the tick `sailAt` on the way `sail`.
  boat?: { id: string; home: { x: number; y: number }; sailAt: number; sail?: [number, number][] };
}
export const supplyCaravans = new Map<string, SupplyCaravan>();
export const caravansForSave = () => [...supplyCaravans.values()].map((c) => structuredClone(c));
export function restoreCaravans(saved: SupplyCaravan[] | undefined) {
  supplyCaravans.clear();
  for (const c of saved ?? []) supplyCaravans.set(c.id, structuredClone(c));
}

// Q4b.11: the rest of a way takes `slow` instead of what it was reckoned at (the weather turned). Returns the tick shift of
// a moment on it.
export function repace(j: Pick<Journey, "start" | "path"> & { slow?: number }, slow: number, tick: number): (at: number) => number {
  const by = slow / (j.slow ?? slow), now = tick - j.start;
  j.slow = slow;
  if (Math.abs(by - 1) < 1e-6 || now >= j.path[j.path.length - 1].t) return (at) => at;
  const here = { ...roadPosition(j, tick), t: now };
  // (A leg by water takes as long as before.)
  let was = now, at = now;
  j.path = [here, ...j.path.filter((p) => p.t > now).map((p) => { at += (p.t - was) * (p.wet ? 1 : by); was = p.t; return { ...p, t: Math.round(at) }; })];
  return (at) => Math.round(tick + (at - tick) * by);
}

// ---- saves ---- (the units are saved with the colonists, saves.ts)
export type SavedJourney = Omit<Journey, "units"> & { units: string[] };
export const journeysForSave = (): SavedJourney[] => [...journeys.values()].map((j) => ({ ...j, units: j.units.map((c) => c.id) }));
export function restoreJourneys(saved: SavedJourney[] | undefined) {
  journeys.clear();
  for (const s of saved ?? []) {
    const units = s.units.map((id) => colonists.get(id)).filter((c): c is Colonist => !!c);
    for (const c of units) colonists.delete(c.id);
    journeys.set(s.key, { ...s, units });
  }
}
