// Q4b.2 hosts travelling on the world map (hostTravel.ts moves them): the store only, a leaf so that followers.ts, armyUpkeep.ts
// and saves.ts can read it. The soldiers of a host on the road are off the map, like followers in a room with their hero.
import type { Colonist } from "./types.js";
import { colonists } from "./state.js";

// A point of the way, in tiles, and the ticks from the start at which the host is there.
export interface RoadPoint { x: number; y: number; t: number }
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
export function roadPosition(j: Journey, tick: number): { x: number; y: number } {
  const t = tick - j.start, i = j.path.findIndex((p) => p.t >= t);
  if (i < 0) return j.path[j.path.length - 1];
  const b = j.path[i], a = j.path[Math.max(0, i - 1)], f = b.t > a.t ? Math.max(0, (t - a.t) / (b.t - a.t)) : 1;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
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
