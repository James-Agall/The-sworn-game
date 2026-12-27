// Q4b.9 a temporary camp's state (progress.hostCamps) and its saves; a leaf. hostCamps.ts runs them.
export type CampPart = "healer" | "smithy" | "lookout";
export const CAMP_PARTS: CampPart[] = ["healer", "smithy", "lookout"];
export interface HostCamp {
  id: string;
  name: string;
  x: number;
  y: number;
  // Standing (made); false while the first work is under way.
  up: boolean;
  parts: Partial<Record<CampPart, boolean>>;
  // Each tile laid down: [tile index, the tile, what was there].
  tiles: [number, number, number][];
  work?: { what: "make" | CampPart; end: number };
  // Whether the host is there; how far it has fallen apart (0 whole, 1 gone).
  here: boolean;
  worn: number;
  // Food left in its store while the host is away, and points the last repair kit still has.
  store: number;
  mend: number;
}
export function sanitizeHostCamps(raw: unknown): HostCamp[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const num = (v: unknown, max = Infinity) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  const out = raw.filter((c) => c && typeof c.id === "string" && Number.isInteger(c.x) && Number.isInteger(c.y)).map((c): HostCamp => ({
    id: c.id, name: String(c.name ?? "Camp"), x: c.x, y: c.y, up: c.up === true, parts: Object.fromEntries(CAMP_PARTS.filter((p) => c.parts?.[p] === true).map((p) => [p, true])),
    tiles: (Array.isArray(c.tiles) ? c.tiles : []).filter((t: unknown) => Array.isArray(t) && t.length === 3 && t.every(Number.isInteger)).map((t: [number, number, number]) => [...t]),
    ...(c.work && (c.work.what === "make" || CAMP_PARTS.includes(c.work.what)) && Number.isFinite(c.work.end) ? { work: { what: c.work.what, end: c.work.end } } : {}),
    here: c.here === true, worn: num(c.worn, 1), store: num(c.store), mend: num(c.mend),
  }));
  return out.length ? out : undefined;
}

// w palisade, H fire, T tent, x b c the supply store; h m l the healer's tent, the smithy and the lookout, once made.
export const PLAN = [
  "wwwwwwwwwwwww",
  "w...........w",
  "w.T.T...T.T.w",
  "w...........w",
  "w.h...H...m.w",
  "w.h.......n.w",
  "w...........w",
  "w.T.xb....l.w",
  "w...c.......w",
  "w.T.......T.w",
  "w...........w",
  "wwwww...wwwww",
];
export const HALF_X = 6, HALF_Y = 6;
export const works = (c: HostCamp, part: CampPart) => c.up && c.parts[part] && c.worn < 0.5;
