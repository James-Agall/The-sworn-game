// clearingSave.ts: what a "clear" order's troops carry, as saved with the clan (ClanProgress.clearings), and its save check.
// Data only; the doing is in clearing.ts.
import type { BodyGearPiece, MobKind } from "@colony/shared/protocol";
import { canBePrisoner } from "./prisoners.js";

type XY = { x: number; y: number };
export type Gear = BodyGearPiece & { from?: string };
export type Stage = "go" | "fight" | "inside" | "search" | "home";
export interface Clearing {
  units: string[];
  // How many set out: they come out again when most of them have fallen.
  sent: number;
  tx: number;
  ty: number;
  name: string;
  stage: Stage;
  goods: Record<string, number>;
  items: Record<string, number[]>;
  gear: Gear[];
  // Relics from the coffers, for the hero.
  relics?: number;
  freed: XY[];
  // Beaten inside, by kind (the prisoners come out with the troops).
  beaten: MobKind[];
  // Given another order midway: what they carry waits until they come home.
  held?: boolean;
}

export function sanitizeClearings(raw: unknown): Clearing[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const num = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Number(v)) : 0), obj = (v: unknown) => (v && typeof v === "object" ? Object.entries(v) : []);
  const out = raw.slice(0, 100).filter((c) => c && Array.isArray(c.units) && Number.isInteger(c.tx) && Number.isInteger(c.ty)).map((c): Clearing => ({
    units: c.units.filter((u: unknown) => typeof u === "string").slice(0, 1000), sent: num(c.sent), tx: c.tx, ty: c.ty, name: String(c.name ?? "camp").slice(0, 40),
    stage: (["go", "fight", "inside", "search", "home"] as Stage[]).includes(c.stage) ? c.stage : "home",
    goods: Object.fromEntries(obj(c.goods).map(([k, n]) => [k, num(n)])), items: Object.fromEntries(obj(c.items).filter(([, l]) => Array.isArray(l)).map(([k, l]) => [k, (l as unknown[]).slice(0, 5).map(num)])),
    gear: (Array.isArray(c.gear) ? c.gear : []).slice(0, 1000).filter((g: Gear) => g && (g.slot === "armour" || g.slot === "weapon") && Number.isInteger(g.tier)),
    freed: (Array.isArray(c.freed) ? c.freed : []).slice(0, 100).map((f: XY) => ({ x: num(f?.x), y: num(f?.y) })), beaten: (Array.isArray(c.beaten) ? c.beaten : []).filter((k: unknown) => canBePrisoner(k)).slice(0, 100),
    ...(num(c.relics) ? { relics: Math.min(20, Math.floor(num(c.relics))) } : {}),
    ...(c.held === true ? { held: true } : {}),
  }));
  return out.length ? out : undefined;
}
