// Q4c.1 a clan's boats (progress.boats): built at a Dock or Shipyard (progression.ts recipes), then moored at its shore.
import { BOATS, YARD_DEEP_RADIUS_TILES, isBoatKind, isBoatWater, type BoatKind } from "@colony/shared/boats";
import { TileType, isWaterTile } from "@colony/shared/protocol";
import { WaterDepth } from "@colony/shared/water";
import { state } from "./state.js";
import { snapshotDirty } from "./items.js";
import { tileAtOrNone, waterDepth } from "./tiles.js";

export interface Boat {
  id: string;
  kind: BoatKind;
  // The water tile it lies on.
  x: number;
  y: number;
  hp: number;
  // Q4c.2 hired in a port (ports.ts): goes back there at this tick.
  hired?: { from: string; until: number; warned?: true };
}
// How far from its yard a new boat may be moored when the nearer water is taken.
const BERTH_RADIUS_TILES = 8;

export const floats = (x: number, y: number) => isBoatWater(tileAtOrNone(x, y)) && waterDepth(x, y) === WaterDepth.Deep;

// Deep water tiles round a yard, nearest first. A Shipyard wants the sea.
export function berths(tx: number, ty: number, yard: TileType, radius = YARD_DEEP_RADIUS_TILES): [number, number][] {
  const out: [number, number][] = [];
  for (let y = ty - radius; y <= ty + radius; y++) for (let x = tx - radius; x <= tx + radius; x++)
    if ((yard !== TileType.Shipyard || tileAtOrNone(x, y) === TileType.SeaWater) && floats(x, y)) out.push([x, y]);
  return out.sort((a, b) => Math.hypot(a[0] - tx, a[1] - ty) - Math.hypot(b[0] - tx, b[1] - ty));
}

// Why a yard cannot stand here, or "" when the shore will do.
export function yardShoreProblem(tx: number, ty: number, yard: TileType): string {
  let shore = false;
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) if (isWaterTile(tileAtOrNone(x, y))) shore = true;
  if (shore && berths(tx, ty, yard).length) return "";
  if (yard === TileType.Shipyard) return "A Shipyard must stand on the coast, right beside the sea";
  return shore ? "This water is too shallow for boats: a Dock needs a big river, a lake or the sea" : "A Dock must stand on a shore, right beside the water";
}

// A finished boat goes into the nearest free water by its yard.
export function launchBoat(kind: BoatKind, tx: number, ty: number, yard: TileType): Boat | null {
  const near = berths(tx, ty, yard, BERTH_RADIUS_TILES);
  return near.length ? addBoat(kind, near) : null;
}
// A new boat on the first of `spots` that is free.
export function addBoat(kind: BoatKind, spots: [number, number][], extra: Partial<Boat> = {}): Boat {
  const boats = (state.progress.boats ??= []);
  const [x, y] = spots.find(([bx, by]) => !boats.some((b) => Math.floor(b.x) === bx && Math.floor(b.y) === by)) ?? spots[0];
  let n = 1;
  while (boats.some((b) => b.id === `boat-${n}`)) n++;
  const boat: Boat = { id: `boat-${n}`, kind, x, y, hp: BOATS[kind].hp, ...extra };
  boats.push(boat);
  snapshotDirty.add(state.clan.id);
  return boat;
}

// "Moored here: 2 Rowboats, 1 Fishing boat".
export function mooredLine(tx: number, ty: number): string {
  const here = (state.progress.boats ?? []).filter((b) => Math.max(Math.abs(b.x - tx), Math.abs(b.y - ty)) <= BERTH_RADIUS_TILES);
  const parts = Object.entries(BOATS).map(([k, d]) => ({ n: here.filter((b) => b.kind === k).length, d })).filter((r) => r.n > 0).map(({ n, d }) => `${n} ${n === 1 ? d.label : d.plural}`);
  return parts.length ? `Moored here: ${parts.join(", ")}` : "";
}

export function sanitizeBoats(raw: unknown): Boat[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.filter((b) => b && typeof b.id === "string" && isBoatKind(b.kind) && Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.hp))
    .map((b): Boat => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, hp: Math.max(1, Math.min(BOATS[b.kind as BoatKind].hp, b.hp)),
      ...(b.hired && typeof b.hired.from === "string" && Number.isFinite(b.hired.until) ? { hired: { from: b.hired.from, until: b.hired.until, ...(b.hired.warned === true ? { warned: true as const } : {}) } } : {}),
    }));
  return out.length ? out : undefined;
}
