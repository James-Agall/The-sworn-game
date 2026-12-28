// Q4c.1 a clan's boats (progress.boats): built at a Dock or Shipyard (progression.ts recipes), then moored at its shore.
import { BOATS, YARD_DEEP_RADIUS_TILES, isBoatKind, isBoatWater, isBoatYard, type BoatKind } from "@colony/shared/boats";
import { TileType, isWaterTile } from "@colony/shared/protocol";
import { WaterDepth } from "@colony/shared/water";
import { clans, state, tileClan } from "./state.js";
import { snapshotDirty } from "./items.js";
import { inBounds, tileAtOrNone, waterDepth } from "./tiles.js";
import type { Player, ResourceKey, TileCoord } from "./types.js";

export interface Boat {
  id: string;
  kind: BoatKind;
  // Where its middle is, in tiles.
  x: number;
  y: number;
  hp: number;
  // Q4c.3 (sailing.ts) the way it points, the profile key of the hero at the helm, the way it is sent and where to, its load.
  dir?: number;
  pilot?: string;
  route?: [number, number][];
  bound?: string;
  cargo?: Partial<Record<ResourceKey, number>>;
  // Q4c.4 (ferries.ts) who is on it, by colonist id; the two berths and landings a ferry runs between, the side it carries them to.
  aboard?: string[];
  ferry?: { name: string; berth: [[number, number], [number, number]]; land: [TileCoord, TileCoord]; seconds: number; to?: number; since?: number };
  // Q4c.5 (barges.ts) on a trade run to a port town, or carrying a host's supplies (the caravan's id).
  trade?: { site: string; name: string; home: [number, number]; value: number; leg: "out" | "sell" | "back"; until?: number };
  errand?: string;
  // Q4c.7 (seaFight.ts; neither is saved) the fight it is grappled in, and until when pirates that robbed it leave it alone.
  fight?: string;
  robbedUntil?: number;
  // How far it burns (0-1), in such a fight.
  fire?: number;
  // Q4c.8 (crews.ts) no crew aboard; the dawns its crew went unpaid and unfed.
  laidUp?: true;
  unpaid?: number;
  unfed?: number;
  // Q4c.2 hired in a port (ports.ts): goes back there at this tick.
  hired?: { from: string; until: number; warned?: true };
}
// How far from its yard a new boat may be moored when the nearer water is taken.
const BERTH_RADIUS_TILES = 8;

export const floats = (x: number, y: number) => isBoatWater(tileAtOrNone(x, y)) && waterDepth(x, y) === WaterDepth.Deep;

// Whether a Dock or Shipyard (of `clan`, or anyone's) stands within `r` tiles.
export function nearYard(tx: number, ty: number, r = YARD_DEEP_RADIUS_TILES, clan?: number): boolean {
  for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++)
    if (inBounds(x, y) && isBoatYard(tileAtOrNone(x, y)) && (clan === undefined || (tileClan.get(y * state.WORLD_TILES_X + x) ?? 0) === clan)) return true;
  return false;
}
// E near a boat: sailing.ts puts its handler here, so that herolife.ts need not import it (an import loop).
export const boatHands = { interact: (_p: Player, _target?: { x: number; y: number }): boolean => false, canLand: (_p: Player): boolean => false,
  // E in a fight on the water (seaFight.ts).
  inFight: (_p: Player, _b: Boat): void => {} };
// The boat this hero has the helm of.
export const boatOfHero = (p: Player): Boat | undefined => clans[p.clan ?? 0]?.progress.boats?.find((b) => b.pilot === p.profileKey);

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
// The first of `spots` with clear water round the hull and no other boat close by; short of that, the first not taken.
const BERTH_CLEAR: Record<BoatKind, number> = { rowboat: 1, fishingBoat: 1, riverBarge: 2, seaShip: 2 };
export function freeBerth(kind: BoatKind, spots: [number, number][]): [number, number] {
  const boats = state.progress.boats ?? [], r = BERTH_CLEAR[kind], gap = ([x, y]: [number, number]) => Math.min(Infinity, ...boats.map((b) => Math.hypot(b.x - x - 0.5, b.y - y - 0.5)));
  const clear = ([x, y]: [number, number]) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (!isWaterTile(tileAtOrNone(x + a, y + b))) return false; return true; };
  return spots.find((s) => gap(s) >= 4 && clear(s)) ?? spots.find((s) => gap(s) >= 2) ?? spots.find((s) => gap(s) > 0.5) ?? spots[0];
}
// A new boat on the first of `spots` that is free.
export function addBoat(kind: BoatKind, spots: [number, number][], extra: Partial<Boat> = {}): Boat {
  const boats = (state.progress.boats ??= []);
  const [x, y] = freeBerth(kind, spots);
  let n = 1;
  while (boats.some((b) => b.id === `boat-${n}`)) n++;
  const boat: Boat = { id: `boat-${n}`, kind, x: x + 0.5, y: y + 0.5, hp: BOATS[kind].hp, ...extra };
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

const ferryOk = (f: Boat["ferry"]) => !!f && typeof f.name === "string" && Number.isFinite(f.seconds) && (f.to === undefined || f.to === 0 || f.to === 1)
  && [f.berth, f.land].every((q) => Array.isArray(q) && q.length === 2) && f.berth.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) && f.land.every((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y));
const tradeOk = (t: Boat["trade"]) => !!t && typeof t.site === "string" && typeof t.name === "string" && Number.isFinite(t.value) && ["out", "sell", "back"].includes(t.leg) && Array.isArray(t.home) && t.home.length === 2 && t.home.every(Number.isFinite);
export function sanitizeBoats(raw: unknown): Boat[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.filter((b) => b && typeof b.id === "string" && isBoatKind(b.kind) && Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.hp))
    .map((b): Boat => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, hp: Math.max(1, Math.min(BOATS[b.kind as BoatKind].hp, b.hp)),
      ...(Number.isFinite(b.dir) ? { dir: b.dir } : {}), ...(typeof b.pilot === "string" ? { pilot: b.pilot } : {}),
      ...(Array.isArray(b.route) && b.route.length && b.route.every((q: unknown) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) ? { route: b.route.map((q: [number, number]) => [...q] as [number, number]) } : {}),
      ...(typeof b.bound === "string" ? { bound: b.bound } : {}), ...(b.cargo && typeof b.cargo === "object" ? { cargo: Object.fromEntries(Object.entries(b.cargo).filter(([, n]) => Number.isFinite(n) && (n as number) > 0)) } : {}),
      ...(Array.isArray(b.aboard) && b.aboard.every((q: unknown) => typeof q === "string") ? { aboard: b.aboard } : {}), ...(ferryOk(b.ferry) ? { ferry: b.ferry } : {}),
      ...(b.laidUp === true ? { laidUp: true as const } : {}), ...(Number.isInteger(b.unpaid) && b.unpaid > 0 ? { unpaid: b.unpaid } : {}), ...(Number.isInteger(b.unfed) && b.unfed > 0 ? { unfed: b.unfed } : {}),
      ...(tradeOk(b.trade) ? { trade: b.trade } : {}), ...(typeof b.errand === "string" ? { errand: b.errand } : {}),
      ...(b.hired && typeof b.hired.from === "string" && Number.isFinite(b.hired.until) ? { hired: { from: b.hired.from, until: b.hired.until, ...(b.hired.warned === true ? { warned: true as const } : {}) } } : {}),
    }));
  return out.length ? out : undefined;
}
