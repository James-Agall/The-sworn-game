// spoilsData.ts: Q3b.2 the shape of a clan's spoils (progress.spoils) and its save check. Data only, so the save code
// (progression.ts) and the equipment code (heroes.ts) can use it without importing the looting logic (spoils.ts).
import { EQUIP_TIERS, armourCultureOf, type BodyGearPiece, type EquipSlot, type MobKind } from "@colony/shared/protocol";
import { canBePrisoner } from "./prisoners.js";

// One looted piece waiting on the loot screen or carried with the army.
export interface SpoilsPiece extends BodyGearPiece {
  id: string;
  // What it came off (a mob kind, or "<name>'s old kit").
  from: string;
  // The body (gravestone id = the dead mob's id) it came off; missing for a soldier's old kit.
  body?: string;
}
export interface SpoilsState {
  // Gathered by the troops after a battle, to sort on the loot screen.
  pile: SpoilsPiece[];
  // Going with the army (hand-looted, or sent here from the pile), at most the carry capacity.
  carry: SpoilsPiece[];
  // The condition (1..99) of each worn piece in the colony stock, by slot and tier - 1; every other piece in
  // state.equipment is as new (100). Never longer than the stock count (heroes.ts stockConditions trims it).
  wear: Record<EquipSlot, number[][]>;
  next: number;
  // Q3b.4: repair kits the smith made, carried with the army (heroes.ts handleUseRepairKit).
  kits?: number;
  // Q3b.6: freed captives waiting for the hero's choice on the loot screen (settle, recruit or return home), or on
  // their way home (`returnIn` seconds left).
  captives?: CaptiveGroup[];
}
export interface CaptiveGroup {
  id: string;
  n: number;
  // Q4.8: beaten enemies taken prisoner, the kind of each (n of them); missing for freed captives.
  enemy?: MobKind[];
  // The fallen camp's hearth (siteId) and where it stood; the camp's name for the screen.
  hearth: string;
  x: number;
  y: number;
  from: string;
  // Their home town (a human site id) and its name; missing when no town stands.
  home?: string;
  homeName?: string;
  returnIn?: number;
  // The hero (player id) who freed them, and whether the screen was put before that hero (not saved: shown again
  // after a load).
  by?: string;
  shown?: boolean;
  // A dawn has passed since they were freed (the next one settles them; not saved).
  dawn?: boolean;
}

export const emptyWear = (): Record<EquipSlot, number[][]> => ({
  armour: Array.from({ length: EQUIP_TIERS }, () => []),
  weapon: Array.from({ length: EQUIP_TIERS }, () => []),
});

const cond = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(1, Math.min(100, Math.round(v))) : 100);

function piece(raw: unknown): SpoilsPiece | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.slot !== "armour" && r.slot !== "weapon") return null;
  const tier = Number(r.tier);
  if (!Number.isInteger(tier) || tier < 1 || tier > EQUIP_TIERS || typeof r.id !== "string") return null;
  return {
    id: r.id.slice(0, 24), slot: r.slot, tier, condition: cond(r.condition), from: typeof r.from === "string" ? r.from.slice(0, 48) : "",
    ...(typeof r.body === "string" ? { body: r.body.slice(0, 48) } : {}), ...(typeof r.rare === "string" ? { rare: r.rare.slice(0, 32) } : {}),
    ...(r.slot === "armour" && armourCultureOf(r.culture) ? { culture: armourCultureOf(r.culture) } : {}),
  };
}

function captive(raw: unknown): CaptiveGroup | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = Math.floor(Number(r.n)), x = Math.floor(Number(r.x)), y = Math.floor(Number(r.y));
  if (typeof r.id !== "string" || typeof r.hearth !== "string" || !(n > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const back = Math.floor(Number(r.returnIn));
  const enemy = Array.isArray(r.enemy) ? r.enemy.slice(0, 50).filter(canBePrisoner) : null;
  if (enemy && !enemy.length) return null;
  return {
    id: r.id.slice(0, 24), n: enemy ? enemy.length : Math.min(50, n), ...(enemy ? { enemy } : {}), hearth: r.hearth.slice(0, 64), x, y, from: typeof r.from === "string" ? r.from.slice(0, 48) : "",
    ...(typeof r.home === "string" ? { home: r.home.slice(0, 64), homeName: typeof r.homeName === "string" ? r.homeName.slice(0, 48) : "" } : {}),
    ...(back >= 0 && r.home ? { returnIn: Math.min(999, back) } : {}), ...(typeof r.by === "string" ? { by: r.by.slice(0, 64) } : {}),
  };
}

// The clan's spoils, made empty on first use.
export function spoilsOfClan(c: { progress: { spoils?: SpoilsState } }): SpoilsState {
  return (c.progress.spoils ??= { pile: [], carry: [], wear: emptyWear(), next: 1 });
}

// Save / load: malformed pieces dropped; nothing kept when it is all empty.
export function sanitizeSpoils(raw: unknown): SpoilsState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 1000).map(piece).filter((p): p is SpoilsPiece => !!p) : []);
  const wear = emptyWear();
  const rw = r.wear as Record<string, unknown> | undefined;
  for (const slot of ["armour", "weapon"] as EquipSlot[]) {
    const tiers = rw && Array.isArray(rw[slot]) ? (rw[slot] as unknown[]) : [];
    for (let t = 0; t < EQUIP_TIERS; t++) {
      const l = Array.isArray(tiers[t]) ? (tiers[t] as unknown[]) : [];
      wear[slot][t] = l.slice(0, 5000).map(cond).filter((c) => c < 100);
    }
  }
  const out: SpoilsState = { pile: list(r.pile), carry: list(r.carry), wear, next: Math.max(1, Math.floor(Number(r.next)) || 1) };
  const kits = Math.max(0, Math.min(999, Math.floor(Number(r.kits)) || 0));
  if (kits) out.kits = kits;
  const captives = Array.isArray(r.captives) ? r.captives.slice(0, 50).map(captive).filter((g): g is CaptiveGroup => !!g) : [];
  if (captives.length) out.captives = captives;
  const anyWear = Object.values(wear).some((tiers) => tiers.some((l) => l.length));
  return out.pile.length || out.carry.length || anyWear || kits || captives.length ? out : undefined;
}
